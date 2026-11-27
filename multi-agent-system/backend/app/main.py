import json
import asyncio
from typing import Any, AsyncGenerator, Optional
import httpx
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from sse_starlette.sse import EventSourceResponse

from app.models import WorkflowRequest, WorkflowResponse, HealthStatus
from app.graph import app as graph_app, AgentState

app = FastAPI(
    title="LangGraph Multi-Agent Researcher & Writer API",
    description="FastAPI service executing a LangGraph workflow with DuckDuckGo Researcher and Ollama Writer agents.",
    version="1.0.0"
)

# Configure CORS
origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    """Root endpoint to check API availability."""
    return {
        "service": "LangGraph Multi-Agent Research & Writer Backend",
        "status": "online",
        "docs_url": "/docs"
    }


@app.get("/api/health", response_model=HealthStatus)
async def check_health(base_url: str = "http://127.0.0.1:11434"):
    """Health check endpoint: verifies backend status, queries local Ollama version,

    and checks whether the 'llama3' model is pulled and available.
    """
    ollama_base_url = base_url.rstrip("/")
    ollama_running = False
    ollama_version = None
    llama3_available = False
    available_models = []
    message = "Ollama connection failed"

    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            # Check version
            ver_resp = await client.get(f"{ollama_base_url}/api/version")
            if ver_resp.status_code == 200:
                ollama_running = True
                ollama_version = ver_resp.json().get("version", "unknown")

            # Check installed models
            tags_resp = await client.get(f"{ollama_base_url}/api/tags")
            if tags_resp.status_code == 200:
                models_data = tags_resp.json().get("models", [])
                available_models = [m.get("name", "") for m in models_data]
                llama3_available = any("llama3" in m.lower() for m in available_models)

            if ollama_running:
                if llama3_available:
                    message = f"Ollama {ollama_version} is active and 'llama3' is ready."
                else:
                    message = f"Ollama {ollama_version} is active, but 'llama3' was not found in tags list. Available models: {', '.join(available_models) if available_models else 'None'}."
    except Exception as e:
        message = f"Ollama not reachable at {ollama_base_url}: {str(e)}"

    return HealthStatus(
        status="healthy",
        ollama_running=ollama_running,
        ollama_version=ollama_version,
        llama3_available=llama3_available,
        available_models=available_models,
        message=message
    )


GROQ_FALLBACK_MODELS = [
    {"id": "llama-3.1-8b-instant", "name": "Llama 3.1 8B Instant"},
    {"id": "openai/gpt-oss-120b", "name": "GPT OSS 120B"},
]
GROQ_EXCLUDED_MODEL_SUBSTRINGS = (
    "whisper",
    "guard",
    "safeguard",
    "tts",
    "embedding",
    "orpheus",
    "playai",
    "canopylabs",
)


@app.get("/api/groq-models")
async def get_groq_models(
    api_key: Optional[str] = None,
    x_api_key: Optional[str] = Header(default=None, alias="x-api-key"),
):
    """Fetch active chat models from Groq API, filtering out audio/guard/embedding models."""
    resolved_key = (api_key or x_api_key or "").strip()
    if not resolved_key:
        return {"models": GROQ_FALLBACK_MODELS}

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                "https://api.groq.com/openai/v1/models",
                headers={"Authorization": f"Bearer {resolved_key}"},
            )
            if resp.status_code != 200:
                return {"models": GROQ_FALLBACK_MODELS}

            data = resp.json()
            models = [
                {"id": m["id"], "name": m["id"]}
                for m in data.get("data", [])
                if isinstance(m, dict)
                and m.get("id")
                and not any(sub in m["id"].lower() for sub in GROQ_EXCLUDED_MODEL_SUBSTRINGS)
            ]
            if not models:
                return {"models": GROQ_FALLBACK_MODELS}

            models.sort(key=lambda item: (item["id"] != "llama-3.1-8b-instant", item["id"]))
            return {"models": models}
    except Exception:
        return {"models": GROQ_FALLBACK_MODELS}


async def run_graph_stream_generator(
    topic: str,
    provider: str = "ollama",
    model: str = "llama3",
    api_key: Optional[str] = None,
    base_url: str = "http://127.0.0.1:11434",
    num_threads: int = 2,
    request: Optional[Request] = None
) -> AsyncGenerator[Any, None]:
    """Async generator to stream LangGraph pipeline execution step-by-step via SSE."""
    initial_state: AgentState = {
        "topic": topic,
        "research_data": [],
        "blog_post": "",
        "error": None,
        "provider": provider,
        "model": model,
        "api_key": api_key,
        "base_url": base_url,
        "num_threads": num_threads
    }

    try:
        # Check disconnection
        if request is not None and await request.is_disconnected():
            print(f"[SSE] Client disconnected prior to execution for topic: '{topic}'")
            return

        # 1. Pipeline Start
        yield {
            "event": "message",
            "data": json.dumps({"node": "pipeline", "status": "running"})
        }
        await asyncio.sleep(0.05)

        # 2. Researcher Node Start
        yield {
            "event": "message",
            "data": json.dumps({"node": "Researcher", "status": "running"})
        }
        await asyncio.sleep(0.05)

        accumulated_state = dict(initial_state)

        # LangGraph async stream over nodes with 10s SSE keep-alive & fast disconnect checks
        stream_iter = graph_app.astream(initial_state).__aiter__()
        client_disconnected = False
        try:
            while True:
                if request is not None and await request.is_disconnected():
                    client_disconnected = True
                    print(f"[SSE] Client disconnected during stream execution for topic: '{topic}'")
                    break

                next_task = asyncio.create_task(stream_iter.__anext__())
                idle_seconds = 0
                try:
                    while True:
                        try:
                            chunk = await asyncio.wait_for(asyncio.shield(next_task), timeout=1.0)
                            break
                        except asyncio.TimeoutError:
                            if request is not None and await request.is_disconnected():
                                client_disconnected = True
                                next_task.cancel()
                                print(f"[SSE] Client disconnected during stream execution for topic: '{topic}'")
                                break
                            idle_seconds += 1
                            if idle_seconds >= 10:
                                idle_seconds = 0
                                yield b": keep-alive\n\n"
                except StopAsyncIteration:
                    break
                finally:
                    if not next_task.done():
                        next_task.cancel()
                        await asyncio.gather(next_task, return_exceptions=True)

                if client_disconnected or (request is not None and await request.is_disconnected()):
                    client_disconnected = True
                    print(f"[SSE] Client disconnected during stream execution for topic: '{topic}'")
                    break

                for node_name, node_output in chunk.items():
                    if node_name == "Researcher":
                        research_data = node_output.get("research_data", [])
                        researcher_error = node_output.get("error")

                        if researcher_error or not research_data:
                            err_msg = researcher_error or f"No research findings retrieved for '{topic}'."
                            accumulated_state["error"] = err_msg
                            accumulated_state["research_data"] = []

                            # Researcher Failed Event
                            yield {
                                "event": "message",
                                "data": json.dumps({
                                    "node": "Researcher",
                                    "status": "failed",
                                    "error": err_msg
                                })
                            }
                            await asyncio.sleep(0.05)

                            # Pipeline Failed Event
                            yield {
                                "event": "message",
                                "data": json.dumps({
                                    "node": "error",
                                    "status": "failed",
                                    "error": err_msg
                                })
                            }
                            return
                        else:
                            accumulated_state["research_data"] = research_data
                            accumulated_state["error"] = None
                            # Researcher Finished
                            yield {
                                "event": "message",
                                "data": json.dumps({
                                    "node": "Researcher",
                                    "status": "complete",
                                    "data": research_data
                                })
                            }
                            await asyncio.sleep(0.05)

                            # Writer Node Start
                            yield {
                                "event": "message",
                                "data": json.dumps({"node": "Writer", "status": "running"})
                            }
                            await asyncio.sleep(0.05)

                    elif node_name == "Writer":
                        blog_post = node_output.get("blog_post", "")
                        writer_error = node_output.get("error")

                        if writer_error or not blog_post:
                            err_msg = writer_error or "Writer Agent failed to generate content."
                            accumulated_state["error"] = err_msg
                            accumulated_state["blog_post"] = ""

                            # Writer Failed Event
                            yield {
                                "event": "message",
                                "data": json.dumps({
                                    "node": "Writer",
                                    "status": "failed",
                                    "error": err_msg
                                })
                            }
                            await asyncio.sleep(0.05)

                            # Workflow Failed Event
                            yield {
                                "event": "message",
                                "data": json.dumps({
                                    "node": "error",
                                    "status": "failed",
                                    "error": err_msg
                                })
                            }
                            return
                        else:
                            accumulated_state["blog_post"] = blog_post
                            accumulated_state["error"] = None
                            # Writer Finished Event
                            yield {
                                "event": "message",
                                "data": json.dumps({
                                    "node": "Writer",
                                    "status": "complete",
                                    "data": blog_post
                                })
                            }
                            await asyncio.sleep(0.05)
        finally:
            if hasattr(stream_iter, "aclose"):
                await stream_iter.aclose()

        if client_disconnected or (request is not None and await request.is_disconnected()):
            return

        # 3. Complete Event (Only if no error occurred)
        if accumulated_state.get("error") or not accumulated_state.get("blog_post"):
            err_msg = accumulated_state.get("error") or "Pipeline did not generate a completed blog post."
            yield {
                "event": "message",
                "data": json.dumps({
                    "node": "error",
                    "status": "failed",
                    "error": err_msg
                })
            }
        else:
            yield {
                "event": "message",
                "data": json.dumps({
                    "node": "complete",
                    "status": "complete",
                    "result": {
                        "topic": topic,
                        "research_data": accumulated_state.get("research_data", []),
                        "blog_post": accumulated_state.get("blog_post", "")
                    }
                })
            }

    except Exception as e:
        yield {
            "event": "message",
            "data": json.dumps({
                "node": "error",
                "status": "failed",
                "error": str(e)
            })
        }


@app.post("/api/generate-stream")
async def generate_stream(request: Request, body: WorkflowRequest):
    """Server-Sent Events endpoint streaming pipeline progress and final output."""
    if not body.topic.strip():
        raise HTTPException(status_code=400, detail="Topic must not be empty.")

    return EventSourceResponse(
        run_graph_stream_generator(
            topic=body.topic.strip(),
            provider=body.provider,
            model=body.model,
            api_key=body.api_key,
            base_url=body.base_url,
            num_threads=body.num_threads or 2,
            request=request
        )
    )


@app.post("/api/generate-sync", response_model=WorkflowResponse)
async def generate_sync(request: WorkflowRequest):
    """Synchronous fallback endpoint executing the full LangGraph pipeline."""
    if not request.topic.strip():
        raise HTTPException(status_code=400, detail="Topic must not be empty.")

    initial_state: AgentState = {
        "topic": request.topic.strip(),
        "research_data": [],
        "blog_post": "",
        "error": None,
        "provider": request.provider,
        "model": request.model,
        "api_key": request.api_key,
        "base_url": request.base_url,
        "num_threads": request.num_threads or 2
    }

    try:
        final_state = await graph_app.ainvoke(initial_state)
        if final_state.get("error") or not final_state.get("blog_post"):
            err_detail = final_state.get("error") or "Writer Agent failed to generate a valid blog post."
            raise HTTPException(status_code=500, detail=err_detail)

        return WorkflowResponse(
            topic=request.topic.strip(),
            research_data=final_state.get("research_data", []),
            blog_post=final_state.get("blog_post", "")
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Pipeline execution failed: {str(e)}")



if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
