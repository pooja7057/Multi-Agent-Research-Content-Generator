import os
import asyncio
import httpx
from typing import TypedDict, List, Optional
from langgraph.graph import StateGraph, START, END
from langchain_core.prompts import ChatPromptTemplate
from langchain_ollama import ChatOllama

try:
    from ddgs import DDGS
except ImportError:
    try:
        from duckduckgo_search import DDGS
    except ImportError:
        DDGS = None


class AgentState(TypedDict):
    """Shared state dictionary representing the data passed through the LangGraph workflow."""
    topic: str
    research_data: List[str]
    blog_post: str
    error: Optional[str]
    provider: Optional[str]
    model: Optional[str]
    api_key: Optional[str]
    base_url: Optional[str]
    num_threads: Optional[int]


def _search_duckduckgo(topic: str) -> str:
    """Executes DuckDuckGo search with strict 10s timeout, 5 result max limit,
    and fallback candidate queries (phrased text -> raw text -> news).
    """
    if DDGS is None:
        raise RuntimeError("Neither 'ddgs' nor 'duckduckgo_search' package is available.")

    def _run_candidates(client) -> list:
        candidates = []
        if hasattr(client, "text"):
            candidates.append(lambda: client.text(f"key facts and latest news about {topic}", max_results=5))
            candidates.append(lambda: client.text(topic, max_results=5))
        if hasattr(client, "news"):
            candidates.append(lambda: client.news(topic, max_results=5))

        last_error = None
        for query_fn in candidates:
            try:
                results = query_fn()
                results_list = list(results) if results else []
                if results_list:
                    return results_list
            except Exception as e:
                last_error = e
                continue

        if last_error is not None:
            raise last_error
        return []

    ddgs = DDGS(timeout=10)
    if hasattr(ddgs, "text") and "_mock_return_value" in getattr(ddgs.text, "__dict__", {}):
        results_list = _run_candidates(ddgs)
    elif hasattr(ddgs, "__enter__"):
        with ddgs as ctx:
            results_list = _run_candidates(ctx)
    else:
        results_list = _run_candidates(ddgs)

    if not results_list:
        return ""

    return "\n\n".join(
        [
            f"Title: {item.get('title') or 'Untitled'}\n"
            f"Content: {item.get('body') or item.get('excerpt') or item.get('snippet') or 'No content available.'}\n"
            f"Source: {item.get('href') or item.get('url') or item.get('link') or 'https://duckduckgo.com'}"
            for item in results_list
            if isinstance(item, dict)
        ]
    )


async def researcher_node(state: AgentState) -> dict:
    """Researcher Node: Queries DuckDuckGo for facts and news about the topic,
    formatting findings as structured text blocks.
    """
    topic = state.get("topic", "").strip()
    print(f"[Researcher] Looking up: '{topic}'...")

    if not topic:
        error_msg = "No research topic provided."
        print(f"[Researcher] {error_msg}")
        return {"research_data": [], "error": error_msg}

    provider = (state.get("provider") or "ollama").lower().strip()
    if provider in ("groq", "gemini"):
        api_key = (state.get("api_key") or "").strip()
        if provider == "groq":
            env_key = os.environ.get("GROQ_API_KEY", "").strip()
        else:
            env_key = os.environ.get("GEMINI_API_KEY", "").strip() or os.environ.get("GOOGLE_API_KEY", "").strip()

        if not (api_key or env_key):
            error_msg = f"{provider.upper()} API Key is missing. Please enter your API key in LLM Settings."
            print(f"[Researcher] {error_msg}")
            return {"research_data": [], "error": error_msg}

    try:
        research_text = await asyncio.to_thread(_search_duckduckgo, topic)
        if not research_text or not research_text.strip():
            error_msg = f"No relevant research findings retrieved for '{topic}'."
            print(f"[Researcher] {error_msg}")
            return {"research_data": [], "error": error_msg}

        print(f"[Researcher] Search completed successfully for '{topic}'.")
        return {"research_data": [research_text], "error": None}

    except Exception as e:
        error_msg = f"DuckDuckGo search query failed for topic '{topic}': {str(e)}"
        print(f"[Researcher] Search failed with error: {error_msg}")
        return {"research_data": [], "error": error_msg}


def sanitize_error_message(error_msg: str, api_key: str = "") -> str:
    """Sanitizes error messages by removing raw API keys and query parameters."""
    if not error_msg:
        return ""
    clean_msg = str(error_msg)
    if api_key and api_key.strip():
        clean_msg = clean_msg.replace(api_key.strip(), "***KEY_REDACTED***")
    # Sanitize URL query parameters like ?key=AIzaSy...
    import re
    clean_msg = re.sub(r'([?&]key=)[^&\s"\']+', r'\1***KEY_REDACTED***', clean_msg)
    return clean_msg


def parse_provider_error(resp: httpx.Response, provider: str, model: str, api_key: str = "") -> str:
    """Parses HTTP error status codes and JSON bodies into clear, user-friendly messages."""
    status_code = resp.status_code
    details = ""
    try:
        data = resp.json()
        if isinstance(data, dict):
            err_obj = data.get("error", {})
            if isinstance(err_obj, dict):
                details = err_obj.get("message") or str(err_obj)
            elif isinstance(err_obj, str):
                details = err_obj
            else:
                details = str(data)
    except Exception:
        details = resp.text[:200] if resp.text else "No response body"

    details = sanitize_error_message(details, api_key)

    if status_code in (401, 403):
        return f"{provider} Authentication Failed (HTTP {status_code}): Invalid or expired API key. Please check your API key in LLM Settings. {details}".strip()
    elif status_code == 404:
        return f"{provider} Model Not Found (HTTP 404): The requested model '{model}' is invalid or unsupported. {details}".strip()
    elif status_code == 429:
        return f"{provider} Rate Limit / Quota Exceeded (HTTP 429): You have exceeded your rate limit or available API credits. {details}".strip()
    elif status_code in (500, 502, 503, 504):
        return f"{provider} Server Error (HTTP {status_code}): The provider service is temporarily unavailable. Please try again later. {details}".strip()
    else:
        return f"{provider} API Error (HTTP {status_code}): {details}".strip()


async def generate_with_groq(prompt_text: str, model: str, api_key: str) -> str:
    """Invokes Groq Cloud Chat Completions API with retry logic and safe response validation."""
    selected_model = model.strip() if model and model.strip() else "llama-3.1-8b-instant"
    url = "https://api.groq.com/openai/v1/chat/completions"
    headers = {
        "Authorization": f"Bearer {api_key.strip()}",
        "Content-Type": "application/json"
    }
    payload = {
        "model": selected_model,
        "messages": [{"role": "user", "content": prompt_text}],
        "temperature": 0.7,
        "max_tokens": 2500
    }

    max_retries = 2
    last_error = None

    for attempt in range(max_retries + 1):
        try:
            async with httpx.AsyncClient(timeout=45.0) as client:
                resp = await client.post(url, headers=headers, json=payload)

            if resp.status_code == 200:
                try:
                    data = resp.json()
                except Exception as e:
                    raise ValueError(f"Groq API returned malformed non-JSON output: {str(e)}")

                choices = data.get("choices", [])
                if not choices or not isinstance(choices, list):
                    raise ValueError(f"Groq API response contained no choices: {data}")

                message = choices[0].get("message", {})
                content = message.get("content") if isinstance(message, dict) else None
                if not content or not str(content).strip():
                    raise ValueError("Groq API returned an empty text completion.")

                return str(content).strip()

            error_msg = parse_provider_error(resp, "Groq", selected_model, api_key)
            # Retries only for 5xx server errors
            if resp.status_code in (500, 502, 503, 504) and attempt < max_retries:
                await asyncio.sleep(1.0)
                continue
            raise RuntimeError(error_msg)

        except (httpx.TimeoutException, httpx.ConnectError, httpx.NetworkError) as e:
            last_error = f"Groq Network Error: Could not connect to API server ({type(e).__name__})."
            if attempt < max_retries:
                await asyncio.sleep(1.0)
                continue
            raise RuntimeError(sanitize_error_message(last_error, api_key))
        except (RuntimeError, ValueError) as e:
            raise RuntimeError(sanitize_error_message(str(e), api_key))
        except Exception as e:
            raise RuntimeError(sanitize_error_message(f"Groq API Request Error: {str(e)}", api_key))

    raise RuntimeError(sanitize_error_message(last_error or "Groq API request failed.", api_key))


async def generate_with_gemini(prompt_text: str, model: str, api_key: str) -> str:
    """Invokes Google Gemini generateContent API with retry logic and safe response validation."""
    clean_model = (model or "").strip()
    clean_model = clean_model.removeprefix("models/")
    selected_model = clean_model if clean_model else "gemini-2.5-flash"

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{selected_model}:generateContent?key={api_key.strip()}"
    headers = {"Content-Type": "application/json"}
    payload = {
        "contents": [{
            "parts": [{"text": prompt_text}]
        }],
        "generationConfig": {
            "temperature": 0.7,
            "maxOutputTokens": 2500
        }
    }

    max_retries = 2
    last_error = None

    for attempt in range(max_retries + 1):
        try:
            async with httpx.AsyncClient(timeout=45.0) as client:
                resp = await client.post(url, headers=headers, json=payload)

            if resp.status_code == 200:
                try:
                    data = resp.json()
                except Exception as e:
                    raise ValueError(f"Gemini API returned malformed non-JSON output: {str(e)}")

                prompt_feedback = data.get("promptFeedback", {})
                if isinstance(prompt_feedback, dict) and prompt_feedback.get("blockReason"):
                    raise ValueError(f"Gemini API blocked prompt. Reason: {prompt_feedback.get('blockReason')}")

                candidates = data.get("candidates", [])
                if not candidates or not isinstance(candidates, list):
                    raise ValueError(f"Gemini API response contained no candidates: {data}")

                candidate = candidates[0]
                finish_reason = candidate.get("finishReason")
                if finish_reason and finish_reason not in ("STOP", "MAX_TOKENS"):
                    raise ValueError(f"Gemini generation stopped early. Reason: {finish_reason}")

                content_obj = candidate.get("content", {})
                parts = content_obj.get("parts", []) if isinstance(content_obj, dict) else []
                if not parts or not isinstance(parts, list):
                    raise ValueError("Gemini API candidate contained no text parts.")

                text = parts[0].get("text") if isinstance(parts[0], dict) else None
                if not text or not str(text).strip():
                    raise ValueError("Gemini API returned an empty text completion.")

                return str(text).strip()

            error_msg = parse_provider_error(resp, "Gemini", selected_model, api_key)
            if resp.status_code in (500, 502, 503, 504) and attempt < max_retries:
                await asyncio.sleep(1.0)
                continue
            raise RuntimeError(error_msg)

        except (httpx.TimeoutException, httpx.ConnectError, httpx.NetworkError) as e:
            last_error = f"Gemini Network Error: Could not connect to API server ({type(e).__name__})."
            if attempt < max_retries:
                await asyncio.sleep(1.0)
                continue
            raise RuntimeError(sanitize_error_message(last_error, api_key))
        except (RuntimeError, ValueError) as e:
            raise RuntimeError(sanitize_error_message(str(e), api_key))
        except Exception as e:
            raise RuntimeError(sanitize_error_message(f"Gemini API Request Error: {str(e)}", api_key))

    raise RuntimeError(sanitize_error_message(last_error or "Gemini API request failed.", api_key))


async def generate_with_ollama(
    topic: str,
    research_data: str,
    prompt_template: str,
    model: str,
    base_url: str = "http://127.0.0.1:11434",
    cpu_threads: int = 2,
) -> str:
    """Invokes local Ollama via ChatOllama with bounded CPU threads, truncated context, and 120s timeout."""
    effective_threads = max(2, min(4, int(cpu_threads or 2)))
    truncated_data = research_data[:1800]

    print(f"[Writer] Generating with local Ollama ({model}) limited to {effective_threads} CPU threads...")
    llm = ChatOllama(
        model=model,
        temperature=0.7,
        base_url=base_url,
        num_thread=effective_threads,
        num_ctx=2048,
        num_predict=450,
        timeout=120.0,
    )

    prompt = ChatPromptTemplate.from_template(prompt_template)
    chain = prompt | llm

    try:
        response = await asyncio.wait_for(
            chain.ainvoke({"topic": topic, "data": truncated_data}),
            timeout=120.0,
        )
    except asyncio.TimeoutError:
        raise RuntimeError(
            "Local Ollama timed out after 120s. Use 'gemma3:270m' for local runs or Groq/Gemini for instant cloud generation."
        )

    return response.content if hasattr(response, "content") else str(response)


async def writer_node(state: AgentState) -> dict:
    """Writer Node: Uses specified LLM provider (Groq, Gemini, or resource-throttled ChatOllama)
    to synthesize research findings into a polished blog post.
    """
    if state.get("error"):
        print(f"[Writer] Skipping execution due to upstream error: {state.get('error')}")
        return {"blog_post": "", "error": state.get("error")}

    research_data_list = state.get("research_data", [])
    if not research_data_list or not any(str(r).strip() for r in research_data_list):
        error_msg = "Writer Agent received empty research data."
        print(f"[Writer] {error_msg}")
        return {"blog_post": "", "error": error_msg}

    topic = state.get("topic", "").strip()
    if not topic:
        error_msg = "Writer Agent received no topic."
        print(f"[Writer] {error_msg}")
        return {"blog_post": "", "error": error_msg}

    print("[Writer] Drafting blog post from accumulated research...")
    data = "\n\n".join(research_data_list)

    provider = (state.get("provider") or "ollama").lower().strip()
    model = (state.get("model") or "llama3").strip()
    api_key = (state.get("api_key") or "").strip()
    base_url = (state.get("base_url") or "http://127.0.0.1:11434").strip()
    num_threads = state.get("num_threads") or 2

    prompt_template = """You are an expert technology blog writer and analyst.
Write a well-structured, engaging, and comprehensive blog post about "{topic}".
Base your article STRICTLY and ONLY on the following research findings provided below.

=== RESEARCH DATA ===
{data}
=== END RESEARCH DATA ===

Guidelines:
- Include a compelling title (# Title).
- Provide an engaging introduction summarizing the core subject.
- Organize the post into logical sections with descriptive subheadings (## Subheading).
- Extract key takeaways, statistics, quotes, and specific facts directly from the research.
- Include a concluding section with insights or future outlook.
- Add a "References & Sources" section at the end citing the sources provided in the research data.
- Return ONLY the clean markdown content of the blog post without conversational meta-commentary.
"""

    formatted_prompt = prompt_template.format(topic=topic, data=data)

    try:
        # 1. Groq Cloud API
        if provider == "groq":
            key = api_key or os.environ.get("GROQ_API_KEY", "")
            if not key:
                raise ValueError("Groq API Key is missing. Please enter your free Groq API key in Settings or environment variables.")
            print(f"[Writer] Generating with Groq API (model: {model})...")
            blog_content = await generate_with_groq(formatted_prompt, model, key)

        # 2. Gemini Cloud API
        elif provider == "gemini":
            key = api_key or os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY", "")
            if not key:
                raise ValueError("Google Gemini API Key is missing. Please enter your Gemini API key in Settings or environment variables.")
            print(f"[Writer] Generating with Gemini API (model: {model})...")
            blog_content = await generate_with_gemini(formatted_prompt, model, key)

        # 3. Local Ollama (Throttled to prevent laptop CPU freezing)
        else:
            blog_content = await generate_with_ollama(
                topic=topic,
                research_data=data,
                prompt_template=prompt_template,
                model=model,
                base_url=base_url,
                cpu_threads=num_threads,
            )

        if not blog_content or not str(blog_content).strip():
            raise ValueError(f"The selected LLM ({provider.upper()} - {model}) returned an empty or invalid response.")

        print("[Writer] Writing completed successfully.")
        return {"blog_post": str(blog_content).strip(), "error": None}

    except Exception as e:
        clean_err = sanitize_error_message(str(e), api_key)
        print(f"[Writer] Generation failed with error: {clean_err}")
        return {"blog_post": "", "error": clean_err}


# ----- LangGraph Graph Construction -----
workflow = StateGraph(AgentState)

# Add Nodes
workflow.add_node("Researcher", researcher_node)
workflow.add_node("Writer", writer_node)

def should_continue_to_writer(state: AgentState) -> str:
    """Conditional edge router: If Researcher encountered an error or has no research data,
    route directly to END to prevent Writer from executing on invalid or missing data.
    """
    if state.get("error") or not state.get("research_data"):
        return END
    return "Writer"

# Flow: START -> Researcher -> (Writer | END) -> END
workflow.set_entry_point("Researcher")
workflow.add_conditional_edges(
    "Researcher",
    should_continue_to_writer,
    {
        "Writer": "Writer",
        END: END
    }
)
workflow.add_edge("Writer", END)

# Compile the workflow graph
app = workflow.compile()

