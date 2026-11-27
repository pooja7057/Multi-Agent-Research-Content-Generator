import unittest
from unittest.mock import patch, MagicMock, AsyncMock
import asyncio
import json

from app.graph import _search_duckduckgo, researcher_node, writer_node, AgentState
from app.main import run_graph_stream_generator


class TestPerformanceOptimizations(unittest.TestCase):

    def test_duckduckgo_timeout_and_fallback(self):
        """Verify DuckDuckGo search handles timeouts without crashing or hanging."""
        with patch("app.graph.DDGS") as mock_ddgs:
            mock_inst = MagicMock()
            mock_inst.text.side_effect = TimeoutError("DDGS request timed out")
            mock_inst.__enter__.return_value = mock_inst
            mock_ddgs.return_value = mock_inst

            res = researcher_node({"topic": "AI Breakthroughs", "research_data": [], "blog_post": "", "error": None})
            self.assertEqual(res["research_data"], [])
            self.assertIn("DDGS request timed out", res["error"])

    def test_duckduckgo_limits_results(self):
        """Verify DuckDuckGo search requests at most 5 results with a 10s timeout."""
        with patch("app.graph.DDGS") as mock_ddgs:
            mock_inst = MagicMock()
            mock_inst.text.return_value = [
                {"title": f"T{i}", "body": f"B{i}", "href": f"https://example.com/{i}"}
                for i in range(5)
            ]
            mock_inst.__enter__.return_value = mock_inst
            mock_ddgs.return_value = mock_inst

            results = _search_duckduckgo("Test Topic")
            # Verify DDGS was called with timeout=10 and max_results=5
            mock_ddgs.assert_called_with(timeout=10)
            mock_inst.text.assert_called_with("key facts and latest news about Test Topic", max_results=5)
            self.assertIn("Title: T0", results)
            self.assertIn("Title: T4", results)

    @patch("app.graph.generate_with_groq")
    def test_cloud_llm_never_invokes_ollama(self, mock_groq):
        """Verify cloud providers do not initialize or invoke Ollama."""
        mock_groq.return_value = "# Groq Article\nEverything is fast."
        
        state: AgentState = {
            "topic": "Clean Energy",
            "research_data": ["Solar and wind energy."],
            "blog_post": "",
            "error": None,
            "provider": "groq",
            "model": "llama-3.1-8b-instant",
            "api_key": "gsk_test"
        }

        with patch("app.graph.ChatOllama") as mock_ollama:
            result = writer_node(state)
            self.assertEqual(result["blog_post"], "# Groq Article\nEverything is fast.")
            self.assertIsNone(result["error"])
            mock_ollama.assert_not_called()

    @patch("app.graph.ChatOllama")
    def test_ollama_applies_resource_limits(self, mock_ollama_cls):
        """Verify Ollama sets num_thread, num_ctx, num_predict, and timeout."""
        mock_ollama_instance = MagicMock()
        mock_response = MagicMock()
        mock_response.content = "# Ollama Blog Post\nLocally generated."
        mock_ollama_instance.invoke.return_value = mock_response
        mock_ollama_instance.return_value = mock_response
        mock_ollama_cls.return_value = mock_ollama_instance

        state: AgentState = {
            "topic": "Local AI",
            "research_data": ["Running models locally."],
            "blog_post": "",
            "error": None,
            "provider": "ollama",
            "model": "llama3",
            "api_key": "",
            "num_threads": 2
        }

        result = writer_node(state)
        self.assertEqual(result["blog_post"], "# Ollama Blog Post\nLocally generated.")
        self.assertIsNone(result["error"])

        # Check constructor parameters
        mock_ollama_cls.assert_called_once()
        _, kwargs = mock_ollama_cls.call_args
        self.assertEqual(kwargs.get("model"), "llama3")
        self.assertEqual(kwargs.get("num_thread"), 2)
        self.assertEqual(kwargs.get("timeout"), 60.0)
        self.assertEqual(kwargs.get("num_ctx"), 2048)
        self.assertEqual(kwargs.get("num_predict"), 1500)

    @patch("app.graph.ChatOllama")
    def test_ollama_connection_failure_handled_gracefully(self, mock_ollama_cls):
        """Verify Ollama connection failures fail gracefully without freezing."""
        mock_ollama_instance = MagicMock()
        mock_ollama_instance.invoke.side_effect = ConnectionError("Could not connect to Ollama at http://127.0.0.1:11434")
        mock_ollama_instance.side_effect = ConnectionError("Could not connect to Ollama at http://127.0.0.1:11434")
        mock_ollama_cls.return_value = mock_ollama_instance

        state: AgentState = {
            "topic": "Local AI",
            "research_data": ["Running models locally."],
            "blog_post": "",
            "error": None,
            "provider": "ollama",
            "model": "llama3",
            "api_key": ""
        }

        result = writer_node(state)
        self.assertEqual(result["blog_post"], "")
        self.assertIsNotNone(result["error"])
        self.assertIn("Could not connect to Ollama", result["error"])

    def test_client_disconnect_stops_stream(self):
        """Verify client disconnect immediately aborts stream generation."""
        mock_raw_request = MagicMock()
        # Simulate client disconnected
        mock_raw_request.is_disconnected = AsyncMock(return_value=True)

        async def run_test():
            chunks = []
            async for chunk in run_graph_stream_generator(
                topic="Fast Cancel",
                provider="groq",
                model="llama-3.1-8b-instant",
                api_key="gsk_test",
                req=mock_raw_request
            ):
                chunks.append(chunk)
            return chunks

        chunks = asyncio.run(run_test())
        # Should exit without yielding anything because is_disconnected was True before start
        self.assertEqual(chunks, [])


if __name__ == "__main__":
    unittest.main()
