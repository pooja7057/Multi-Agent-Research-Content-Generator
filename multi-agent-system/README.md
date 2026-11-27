# 🚀 LangGraph Multi-Agent Researcher & Writer

A full-stack, production-ready AI application featuring an autonomous multi-agent pipeline built with **LangGraph**, **FastAPI**, **DuckDuckGo Search**, **Ollama (`llama3`)**, and **React (Vite + Tailwind CSS)**.

---

## 🏛️ Architecture & Workflow

The core multi-agent system is structured as a sequential **LangGraph StateGraph**:

```
[ START ] ───▶ [ Researcher Node (DuckDuckGo ddgs) ] ───▶ [ Writer Node (ChatOllama llama3) ] ───▶ [ END ]
```

1. **Researcher Node**:
   - Uses `DDGS().text()` to query DuckDuckGo for top 5 key facts and authoritative news for the given topic.
   - Parses titles, snippets, and verified source links into the shared `AgentState`.

2. **Writer Node**:
   - Connects to local Ollama (`llama3` at `http://127.0.0.1:11434`) via `langchain-ollama.ChatOllama`.
   - Strictly synthesizes the collected research into a well-structured, formatted Markdown blog post with citations.

3. **FastAPI Backend (`/api/generate-stream`)**:
   - Streams granular agent execution progress (Researcher `running` ➔ `complete`, Writer `running` ➔ `complete`, Final post) using Server-Sent Events (SSE).
   - Provides `/api/generate-sync` as a fallback and `/api/health` to monitor Ollama and `llama3` status.

4. **React Frontend**:
   - Real-time pipeline visualizer (`AgentTimeline.jsx`).
   - Markdown viewer with copy & download features (`BlogPostViewer.jsx`).
   - Source card explorer with external verification links (`ResearchCard.jsx`).
   - Live monospace streaming logs (`SSE`).

---

## 📁 Project Directory Structure

```
multi-agent-system/
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── models.py        # Pydantic schemas (WorkflowRequest, Response, Health)
│   │   ├── graph.py         # LangGraph StateGraph & Node implementations
│   │   └── main.py          # FastAPI app, SSE streaming, health check, CORS
│   └── requirements.txt
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   ├── tailwind.config.js
│   ├── postcss.config.js
│   └── src/
│       ├── App.jsx          # Main application & SSE stream consumer
│       ├── main.jsx
│       ├── index.css
│       └── components/
│           ├── AgentTimeline.jsx   # Execution pipeline stepper
│           ├── ResearchCard.jsx    # Citations & source cards
│           └── BlogPostViewer.jsx  # Markdown renderer & export
└── README.md
```

---

## ⚙️ Prerequisites

1. **Python 3.10+**
2. **Node.js 18+ & npm**
3. **Ollama** installed and running locally:
   - Download Ollama from [ollama.com](https://ollama.com)
   - Start Ollama server:
     ```bash
     ollama serve
     ```
   - Pull the `llama3` model:
     ```bash
     ollama pull llama3
     ```

---

## 🚀 Quick Start Guide

### Step 1: Start the Backend (FastAPI)

1. Open a terminal and navigate to the backend directory:
   ```bash
   cd multi-agent-system/backend
   ```

2. Create and activate a Python virtual environment:
   ```bash
   # Windows (PowerShell)
   python -m venv venv
   .\venv\Scripts\Activate.ps1

   # Linux / macOS
   python3 -m venv venv
   source venv/bin/activate
   ```

3. Install the dependencies:
   ```bash
   pip install -r requirements.txt
   ```

4. Launch the FastAPI server:
   ```bash
   uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
   ```

   * Backend will run at: `http://127.0.0.1:8000`
   * Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`

---

### Step 2: Start the Frontend (Vite + React)

1. Open a new terminal and navigate to the frontend directory:
   ```bash
   cd multi-agent-system/frontend
   ```

2. Install Node dependencies:
   ```bash
   npm install
   ```

3. Start the Vite development server:
   ```bash
   npm run dev
   ```

4. Open your browser and navigate to:
   ```
   http://localhost:5173
   ```

---

## 📡 API Endpoints Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Checks backend status, Ollama availability, and verifies if `llama3` is ready. |
| `POST` | `/api/generate-stream` | Executes the LangGraph pipeline and streams events via SSE. |
| `POST` | `/api/generate-sync` | Synchronous endpoint returning the full `WorkflowResponse`. |
| `GET` | `/docs` | Interactive Swagger / OpenAPI documentation. |

---

## 💡 Example Topics to Try

- `The future of India in every sector`
- `Recent breakthroughs in Agentic AI`
- `The history of temples in India`
- `Quantum computing advancements in 2026`
- `Autonomous space robotics and Mars exploration`
