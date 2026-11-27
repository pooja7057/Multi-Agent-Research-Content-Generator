import unittest
from unittest.mock import patch, MagicMock, AsyncMock
import asyncio
import json

from app.graph import (
    app as graph_app,
    researcher_node,
    writer_node,
    should_continue_to_writer,
    AgentState
)
from app.main import run_graph_stream_generator


class TestWorkflowAndSSE(unittest.TestCase):

    # -------------------------------------------------------------
    # TEST 1 — Successful Execution Sequence
    # -------------------------------------------------------------
    @patch("app.graph.generate_with_groq")
    def test_successful_execution_and_sse_events(self, mock_groq):
        mock_groq.return_value = "# Breakthrough Blog Post\nDetailed AI insights."

        with patch("app.graph.DDGS") as mock_ddgs:
            mock_inst = MagicMock()
            mock_inst.text.return_value = [
                {"title": "AI Breakthrough", "body": "New agent models released.", "href": "https://example.com/ai"}
            ]
            mock_inst.__enter__.return_value = mock_inst
            mock_ddgs.return_value = mock_inst

            async def run():
                events = []
                async for chunk in run_graph_stream_generator(
                    topic="Agentic AI",
                    provider="groq",
                    model="llama-3.1-8b-instant",
                    api_key="gsk_test"
                ):
                    events.append(json.loads(chunk["data"]))
                return events

            events = asyncio.run(run())
            
            # Expected sequence:
            # 1. pipeline: running
            # 2. Researcher: running
            # 3. Researcher: complete
            # 4. Writer: running
            # 5. Writer: complete
            # 6. complete: complete
            self.assertEqual(len(events), 6)
            self.assertEqual(events[0]["node"], "pipeline")
            self.assertEqual(events[0]["status"], "running")

            self.assertEqual(events[1]["node"], "Researcher")
            self.assertEqual(events[1]["status"], "running")

            self.assertEqual(events[2]["node"], "Researcher")
            self.assertEqual(events[2]["status"], "complete")
            self.assertTrue(len(events[2]["data"]) > 0)

            self.assertEqual(events[3]["node"], "Writer")
            self.assertEqual(events[3]["status"], "running")

            self.assertEqual(events[4]["node"], "Writer")
            self.assertEqual(events[4]["status"], "complete")
            self.assertIn("Breakthrough Blog Post", events[4]["data"])

            self.assertEqual(events[5]["node"], "complete")
            self.assertEqual(events[5]["status"], "complete")
            self.assertEqual(events[5]["result"]["topic"], "Agentic AI")

    # -------------------------------------------------------------
    # TEST 2 — Researcher Failure
    # -------------------------------------------------------------
    @patch("app.graph.generate_with_groq")
    def test_researcher_failure_halts_workflow(self, mock_groq):
        with patch("app.graph.DDGS") as mock_ddgs:
            mock_inst = MagicMock()
            mock_inst.text.side_effect = ConnectionError("DuckDuckGo connection refused")
            mock_inst.__enter__.return_value = mock_inst
            mock_ddgs.return_value = mock_inst

            async def run():
                events = []
                async for chunk in run_graph_stream_generator(
                    topic="Network Outage Topic",
                    provider="groq",
                    model="llama-3.1-8b-instant",
                    api_key="gsk_test"
                ):
                    events.append(json.loads(chunk["data"]))
                return events

            events = asyncio.run(run())

            # Expected sequence:
            # 1. pipeline: running
            # 2. Researcher: running
            # 3. Researcher: failed
            # 4. error: failed
            self.assertEqual(len(events), 4)
            self.assertEqual(events[2]["node"], "Researcher")
            self.assertEqual(events[2]["status"], "failed")
            self.assertIn("DuckDuckGo search query failed", events[2]["error"])

            self.assertEqual(events[3]["node"], "error")
            self.assertEqual(events[3]["status"], "failed")

            # Writer must NOT have been called!
            mock_groq.assert_not_called()

            # No complete event
            complete_events = [e for e in events if e.get("node") == "complete"]
            self.assertEqual(len(complete_events), 0)

    # -------------------------------------------------------------
    # TEST 3 — Writer Failure
    # -------------------------------------------------------------
    @patch("app.graph.generate_with_groq")
    def test_writer_failure_marks_pipeline_failed(self, mock_groq):
        mock_groq.side_effect = RuntimeError("Groq Rate Limit Exceeded (HTTP 429)")

        with patch("app.graph.DDGS") as mock_ddgs:
            mock_inst = MagicMock()
            mock_inst.text.return_value = [
                {"title": "Facts", "body": "Important facts.", "href": "https://example.com"}
            ]
            mock_inst.__enter__.return_value = mock_inst
            mock_ddgs.return_value = mock_inst

            async def run():
                events = []
                async for chunk in run_graph_stream_generator(
                    topic="Rate Limit Topic",
                    provider="groq",
                    model="llama-3.1-8b-instant",
                    api_key="gsk_test"
                ):
                    events.append(json.loads(chunk["data"]))
                return events

            events = asyncio.run(run())

            # Expected sequence:
            # 1. pipeline: running
            # 2. Researcher: running
            # 3. Researcher: complete
            # 4. Writer: running
            # 5. Writer: failed
            # 6. error: failed
            self.assertEqual(len(events), 6)
            self.assertEqual(events[2]["node"], "Researcher")
            self.assertEqual(events[2]["status"], "complete")

            self.assertEqual(events[4]["node"], "Writer")
            self.assertEqual(events[4]["status"], "failed")
            self.assertIn("Rate Limit", events[4]["error"])

            self.assertEqual(events[5]["node"], "error")
            self.assertEqual(events[5]["status"], "failed")

            # No complete event
            complete_events = [e for e in events if e.get("node") == "complete"]
            self.assertEqual(len(complete_events), 0)

    # -------------------------------------------------------------
    # TEST 4 — Empty Research Result
    # -------------------------------------------------------------
    @patch("app.graph.generate_with_groq")
    def test_empty_research_result_does_not_execute_writer(self, mock_groq):
        with patch("app.graph.DDGS") as mock_ddgs:
            mock_inst = MagicMock()
            mock_inst.text.return_value = [] # Zero search results
            mock_inst.__enter__.return_value = mock_inst
            mock_ddgs.return_value = mock_inst

            async def run():
                events = []
                async for chunk in run_graph_stream_generator(
                    topic="Empty Search Topic",
                    provider="groq",
                    model="llama-3.1-8b-instant",
                    api_key="gsk_test"
                ):
                    events.append(json.loads(chunk["data"]))
                return events

            events = asyncio.run(run())

            # Researcher must fail due to empty findings
            self.assertEqual(events[2]["node"], "Researcher")
            self.assertEqual(events[2]["status"], "failed")
            self.assertIn("No relevant research findings retrieved", events[2]["error"])

            # Writer must NOT execute
            mock_groq.assert_not_called()

            # No complete event
            complete_events = [e for e in events if e.get("node") == "complete"]
            self.assertEqual(len(complete_events), 0)

    # -------------------------------------------------------------
    # TEST 5 — LangGraph Conditional Edge Routing
    # -------------------------------------------------------------
    def test_langgraph_conditional_edge_logic(self):
        # State with error -> route to END
        state_err: AgentState = {
            "topic": "Test",
            "research_data": [],
            "blog_post": "",
            "error": "Failed lookup",
            "provider": "groq",
            "model": "m",
            "api_key": "k",
            "base_url": "",
            "num_threads": 2
        }
        self.assertEqual(should_continue_to_writer(state_err), "__end__")

        # State with empty research_data -> route to END
        state_empty: AgentState = {
            "topic": "Test",
            "research_data": [],
            "blog_post": "",
            "error": None,
            "provider": "groq",
            "model": "m",
            "api_key": "k",
            "base_url": "",
            "num_threads": 2
        }
        self.assertEqual(should_continue_to_writer(state_empty), "__end__")

        # State with valid research -> route to Writer
        state_valid: AgentState = {
            "topic": "Test",
            "research_data": ["Title: Fact\nContent: Body\nSource: s"],
            "blog_post": "",
            "error": None,
            "provider": "groq",
            "model": "m",
            "api_key": "k",
            "base_url": "",
            "num_threads": 2
        }
        self.assertEqual(should_continue_to_writer(state_valid), "Writer")

    # -------------------------------------------------------------
    # TEST 6 — Sequential Execution Clean State
    # -------------------------------------------------------------
    @patch("app.graph.generate_with_groq")
    def test_sequential_execution_has_isolated_state(self, mock_groq):
        mock_groq.side_effect = [
            "# Topic 1 Post",
            "# Topic 2 Post"
        ]

        with patch("app.graph.DDGS") as mock_ddgs:
            mock_inst = MagicMock()
            mock_inst.text.side_effect = [
                [{"title": "T1", "body": "B1", "href": "https://1.com"}],
                [{"title": "T2", "body": "B2", "href": "https://2.com"}]
            ]
            mock_inst.__enter__.return_value = mock_inst
            mock_ddgs.return_value = mock_inst

            async def run(topic):
                events = []
                async for chunk in run_graph_stream_generator(
                    topic=topic,
                    provider="groq",
                    model="llama-3.1-8b-instant",
                    api_key="gsk_test"
                ):
                    events.append(json.loads(chunk["data"]))
                return events

            # Run 1
            events_1 = asyncio.run(run("Topic One"))
            res_1 = events_1[-1]["result"]
            self.assertEqual(res_1["topic"], "Topic One")
            self.assertEqual(res_1["blog_post"], "# Topic 1 Post")
            self.assertIn("T1", res_1["research_data"][0])

            # Run 2
            events_2 = asyncio.run(run("Topic Two"))
            res_2 = events_2[-1]["result"]
            self.assertEqual(res_2["topic"], "Topic Two")
            self.assertEqual(res_2["blog_post"], "# Topic 2 Post")
            self.assertIn("T2", res_2["research_data"][0])
            self.assertNotIn("T1", res_2["research_data"][0])


if __name__ == "__main__":
    unittest.main()
