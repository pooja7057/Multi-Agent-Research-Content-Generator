import unittest
from unittest.mock import patch, MagicMock
import asyncio
import json
import httpx

from app.graph import writer_node, AgentState
from app.main import run_graph_stream_generator


class TestWriterAgentStatusAndErrorHandling(unittest.TestCase):

    # -------------------------------------------------------------
    # TEST 1: SUCCESSFUL BLOG GENERATION
    # -------------------------------------------------------------
    @patch("app.graph.generate_with_groq")
    def test_successful_blog_generation(self, mock_groq):
        mock_groq.return_value = "# Valid Tech Blog Post\nThis is valid content."

        state: AgentState = {
            "topic": "Quantum Computing",
            "research_data": ["Quantum computing uses qubits."],
            "blog_post": "",
            "error": None,
            "provider": "groq",
            "model": "llama-3.1-8b-instant",
            "api_key": "gsk_test123"
        }

        result = writer_node(state)
        self.assertEqual(result["blog_post"], "# Valid Tech Blog Post\nThis is valid content.")
        self.assertIsNone(result["error"])

        # Stream event verification
        async def run_stream():
            events = []
            async for chunk in run_graph_stream_generator("Quantum Computing", "groq", "llama-3.1-8b-instant", "gsk_test123"):
                events.append(chunk)
            return events

        with patch("app.graph.DDGS") as mock_ddgs:
            mock_ddgs_inst = MagicMock()
            mock_ddgs_inst.text.return_value = [{"title": "t", "body": "b", "href": "h"}]
            mock_ddgs.return_value = mock_ddgs_inst

            events = asyncio.run(run_stream())
            writer_events = [json.loads(e["data"]) for e in events if json.loads(e["data"]).get("node") == "Writer"]
            self.assertTrue(any(e.get("status") == "complete" for e in writer_events))

            complete_events = [json.loads(e["data"]) for e in events if json.loads(e["data"]).get("node") == "complete"]
            self.assertEqual(len(complete_events), 1)

    # -------------------------------------------------------------
    # TEST 2: LLM API FAILURE (e.g. Invalid API Key / Auth Error)
    # -------------------------------------------------------------
    @patch("app.graph.generate_with_groq")
    def test_llm_api_failure(self, mock_groq):
        mock_groq.side_effect = RuntimeError("Groq Authentication Failed (HTTP 401): Invalid API key.")

        state: AgentState = {
            "topic": "Quantum Computing",
            "research_data": ["Quantum data."],
            "blog_post": "",
            "error": None,
            "provider": "groq",
            "model": "llama-3.1-8b-instant",
            "api_key": "bad_key"
        }

        result = writer_node(state)
        # Verify blog_post is EMPTY, NOT error markdown text
        self.assertEqual(result["blog_post"], "")
        self.assertIn("Groq Authentication Failed", result["error"])

        # Stream failure verification
        async def run_stream():
            events = []
            async for chunk in run_graph_stream_generator("Quantum Computing", "groq", "llama-3.1-8b-instant", "bad_key"):
                events.append(chunk)
            return events

        with patch("app.graph.DDGS") as mock_ddgs, patch("app.graph.generate_with_groq", mock_groq):
            mock_ddgs_inst = MagicMock()
            mock_ddgs_inst.text.return_value = [{"title": "t", "body": "b", "href": "h"}]
            mock_ddgs.return_value = mock_ddgs_inst

            events = asyncio.run(run_stream())
            writer_failed_events = [json.loads(e["data"]) for e in events if json.loads(e["data"]).get("node") == "Writer" and json.loads(e["data"]).get("status") == "failed"]
            print("DEBUG WRITER FAILED EVENTS:", writer_failed_events)
            self.assertEqual(len(writer_failed_events), 1)
            self.assertIn("Authentication Failed", writer_failed_events[0]["error"])

            workflow_failed_events = [json.loads(e["data"]) for e in events if json.loads(e["data"]).get("node") == "error"]
            self.assertEqual(len(workflow_failed_events), 1)

    # -------------------------------------------------------------
    # TEST 3: EMPTY LLM RESPONSE
    # -------------------------------------------------------------
    @patch("app.graph.generate_with_gemini")
    def test_empty_llm_response(self, mock_gemini):
        mock_gemini.return_value = "   " # Empty or whitespace only

        state: AgentState = {
            "topic": "AI Breakthroughs",
            "research_data": ["AI research data"],
            "blog_post": "",
            "error": None,
            "provider": "gemini",
            "model": "gemini-1.5-flash",
            "api_key": "AIzaKey"
        }

        result = writer_node(state)
        self.assertEqual(result["blog_post"], "")
        self.assertIn("empty or invalid response", result["error"])

    # -------------------------------------------------------------
    # TEST 4: MALFORMED LLM RESPONSE
    # -------------------------------------------------------------
    @patch("httpx.Client.post")
    def test_malformed_llm_response(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.side_effect = ValueError("Expecting value: line 1 column 1 (char 0)")
        mock_post.return_value = mock_resp

        state: AgentState = {
            "topic": "Space Exploration",
            "research_data": ["Space data"],
            "blog_post": "",
            "error": None,
            "provider": "openai",
            "model": "gpt-4o-mini",
            "api_key": "sk-test"
        }

        result = writer_node(state)
        self.assertEqual(result["blog_post"], "")
        self.assertIn("malformed non-JSON output", result["error"])

    # -------------------------------------------------------------
    # TEST 5: FRONTEND / SSE STATUS CONSISTENCY
    # -------------------------------------------------------------
    def test_status_event_schema_consistency(self):
        # Verify event statuses map strictly to 'running', 'complete', 'failed', 'error'
        valid_statuses = {"running", "complete", "failed"}
        writer_node_keys = {"blog_post", "error"}

        sample_writer_output = writer_node({
            "topic": "T",
            "research_data": ["d"],
            "provider": "groq",
            "api_key": ""
        })

        self.assertTrue(set(sample_writer_output.keys()).issubset(writer_node_keys))
        self.assertEqual(sample_writer_output["blog_post"], "")
        self.assertIsNotNone(sample_writer_output["error"])


if __name__ == "__main__":
    unittest.main()
