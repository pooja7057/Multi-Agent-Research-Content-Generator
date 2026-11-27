# LangGraph Multi-Agent Researcher & Writer

An end-to-end full-stack **Multi-Agent AI Research & Content Generation** system built with **LangGraph**, **FastAPI**, **React (Vite + Tailwind CSS)**, **DuckDuckGo Live Search**, and multi-LLM support across **Groq**, **Google Gemini**, and local **Ollama**.

---

## Architecture & Workflow

The application orchestrates a stateful two-agent LangGraph pipeline (`START → Researcher → Writer → END`) with real-time **Server-Sent Events (SSE)** streaming and instant cancellation support:

1. **01. Researcher Agent (`DuckDuckGo Engine`)** — Queries live web sources via `ddgs`, extracting key facts, news snippets, and verifiable source URLs into shared graph state.
2. **02. Writer Agent (`Multi-LLM Engine`)** — Synthesizes gathered findings into a structured, citation-backed Markdown blog post using your selected cloud or local LLM provider.

---

## Key Features

- **Multi-LLM Provider Switching:** Seamlessly switch between **Groq Cloud API** (`llama-3.1-8b-instant`, `openai/gpt-oss-120b`, plus dynamic chat-model discovery), **Google Gemini API** (`gemini-3.8-flash`, `gemini-2.5-flash`, `gemini-3.5-flash-lite`), and **Local Ollama** (`gemma3:270m`).
- **Real-Time SSE Pipeline & Cancellation:** Live step-by-step status tracking, duration timers, execution stream logs, and an `AbortController`-backed **Cancel Run** button that immediately halts active requests.
- **Resource Saver Mode for Local Inference:** Configurable CPU thread controls (`1–4` threads), token/context caps, and keep-alive SSE heartbeats to prevent laptop CPU freezes during local execution.
- **Interactive Notebook Included:** Includes `langAgent.ipynb` demonstrating the standalone LangGraph agent workflow.

---

## Project Structure

```text
Multi-Agent-Research-Content-Generator/
├── langAgent.ipynb                  # Standalone LangGraph research & writer notebook
├── multi-agent-system/
│   ├── backend/
│   │   ├── app/
│   │   │   ├── main.py              # FastAPI server, SSE streaming, /api/health & /api/groq-models
│   │   │   ├── graph.py             # LangGraph StateGraph, DuckDuckGo researcher & LLM writer nodes
│   │   │   └── models.py            # Pydantic request/response schemas
│   │   └── requirements.txt         # Python dependencies
│   └── frontend/
│       ├── src/
│       │   ├── App.jsx              # Main dashboard, LLM settings modal & SSE stream consumer
│       │   └── components/          # AgentTimeline, ResearchCard & BlogPostViewer
│       └── package.json             # React, Vite & Tailwind CSS dependencies
└── .gitignore

```

---

## Local Setup & Installation

### Prerequisites
- **Python 3.10+**
- **Node.js 18+**
- *(Optional)* **Ollama** installed locally with `ollama pull gemma3:270m` for offline execution, or a free API key from **Groq** / **Google AI Studio**.

### 1. Start the FastAPI Backend
```bash
cd multi-agent-system/backend
python -m venv venv
# Windows PowerShell:
.\venv\Scripts\Activate.ps1
# macOS/Linux:
# source venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
The backend API runs at `http://127.0.0.1:8000`.

### 2. Start the React Frontend
Open a second terminal:
```bash
cd multi-agent-system/frontend
npm install
npm run dev
```
Open **`http://localhost:5173`** in your browser, click **LLM Settings** to choose **Groq**, **Gemini**, or **Ollama**, enter a topic, and click **Run Pipeline**.

---

## Tech Stack

- **Agent Orchestration:** LangGraph, LangChain
- **Backend:** FastAPI, Uvicorn, Pydantic, HTTPX, DuckDuckGo Search (`ddgs`)
- **Frontend:** React, Vite, Tailwind CSS, Lucide Icons
- **LLM Providers:** Groq, Google Gemini, Ollama
