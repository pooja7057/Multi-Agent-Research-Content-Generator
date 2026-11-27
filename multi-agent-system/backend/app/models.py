from typing import List, Optional
from pydantic import BaseModel, Field


class WorkflowRequest(BaseModel):
    """Payload to trigger the LangGraph multi-agent workflow."""
    topic: str = Field(..., description="Topic or prompt for research and writing", min_length=1)
    provider: str = Field(default="ollama", description="LLM provider: groq, gemini, ollama")
    model: str = Field(default="llama3", description="Model name")
    api_key: Optional[str] = Field(default=None, description="API key for cloud provider (Groq, Gemini)")
    base_url: str = Field(default="http://127.0.0.1:11434", description="Ollama API base URL")
    num_threads: Optional[int] = Field(default=2, ge=1, le=16, description="Max CPU threads for Ollama to prevent laptop freezing")


class WorkflowResponse(BaseModel):
    """Final response returned by the multi-agent workflow."""
    topic: str = Field(..., description="The query topic processed")
    research_data: List[str] = Field(..., description="List of raw research findings formatted as text")
    blog_post: str = Field(..., description="Final markdown blog post produced by Writer agent")


class HealthStatus(BaseModel):
    """Health status response for the backend service and Ollama instance."""
    status: str
    ollama_running: bool
    ollama_version: Optional[str] = None
    llama3_available: bool
    available_models: List[str] = Field(default_factory=list)
    message: Optional[str] = None

