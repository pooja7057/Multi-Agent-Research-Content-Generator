import unittest
from unittest.mock import patch, MagicMock
import httpx

from app.graph import generate_with_groq, generate_with_gemini, generate_with_openai, writer_node, sanitize_error_message


class TestCloudProvidersIntegration(unittest.TestCase):

    def test_sanitize_error_message(self):
        secret_key = "gsk_secret1234567890"
        raw_msg = f"Error calling https://api.groq.com/v1?key={secret_key} with key {secret_key}"
        clean = sanitize_error_message(raw_msg, secret_key)
        self.assertNotIn(secret_key, clean)
        self.assertIn("***KEY_REDACTED***", clean)

    # -------------------------------------------------------------
    # 1. SUCCESSFUL API RESPONSES
    # -------------------------------------------------------------
    @patch("httpx.Client.post")
    def test_groq_success(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "choices": [{"message": {"content": "# Groq Blog Post Output"}}]
        }
        mock_post.return_value = mock_resp

        result = generate_with_groq("prompt", "llama-3.1-8b-instant", "gsk_testkey")
        self.assertEqual(result, "# Groq Blog Post Output")
        self.assertEqual(mock_post.call_count, 1)

    @patch("httpx.Client.post")
    def test_gemini_success(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "candidates": [{
                "finishReason": "STOP",
                "content": {"parts": [{"text": "# Gemini Blog Post Output"}]}
            }]
        }
        mock_post.return_value = mock_resp

        result = generate_with_gemini("prompt", "gemini-1.5-flash", "AIzaTestKey")
        self.assertEqual(result, "# Gemini Blog Post Output")
        self.assertEqual(mock_post.call_count, 1)

    @patch("httpx.Client.post")
    def test_openai_success(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "choices": [{"message": {"content": "# OpenAI Blog Post Output"}}]
        }
        mock_post.return_value = mock_resp

        result = generate_with_openai("prompt", "gpt-4o-mini", "sk-TestKey")
        self.assertEqual(result, "# OpenAI Blog Post Output")
        self.assertEqual(mock_post.call_count, 1)

    # -------------------------------------------------------------
    # 2. INVALID API KEYS (401 / 403)
    # -------------------------------------------------------------
    @patch("httpx.Client.post")
    def test_invalid_api_key_401(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 401
        mock_resp.json.return_value = {"error": {"message": "Invalid API key provided."}}
        mock_post.return_value = mock_resp

        with self.assertRaises(RuntimeError) as cm:
            generate_with_groq("prompt", "llama-3.1-8b-instant", "bad_key_123")

        err_str = str(cm.exception)
        self.assertIn("Authentication Failed", err_str)
        self.assertNotIn("bad_key_123", err_str)
        # Verify no retries were attempted for 401
        self.assertEqual(mock_post.call_count, 1)

    # -------------------------------------------------------------
    # 3. UNSUPPORTED / NOT FOUND MODELS (404)
    # -------------------------------------------------------------
    @patch("httpx.Client.post")
    def test_unsupported_model_404(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 404
        mock_resp.json.return_value = {"error": {"message": "Model non-existent-model does not exist."}}
        mock_post.return_value = mock_resp

        with self.assertRaises(RuntimeError) as cm:
            generate_with_openai("prompt", "non-existent-model", "sk-test")

        err_str = str(cm.exception)
        self.assertIn("Model Not Found", err_str)
        self.assertEqual(mock_post.call_count, 1)

    # -------------------------------------------------------------
    # 4. RATE LIMIT / QUOTA ERRORS (429)
    # -------------------------------------------------------------
    @patch("httpx.Client.post")
    def test_rate_limit_429(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 429
        mock_resp.json.return_value = {"error": {"message": "Resource limit reached."}}
        mock_post.return_value = mock_resp

        with self.assertRaises(RuntimeError) as cm:
            generate_with_gemini("prompt", "gemini-1.5-flash", "AIzaKey")

        err_str = str(cm.exception)
        self.assertIn("Rate Limit / Quota Exceeded", err_str)
        self.assertEqual(mock_post.call_count, 1)

    # -------------------------------------------------------------
    # 5. NETWORK FAILURES / TIMEOUTS WITH RETRY
    # -------------------------------------------------------------
    @patch("httpx.Client.post")
    def test_network_timeout_retries(self, mock_post):
        mock_post.side_effect = httpx.TimeoutException("Connection timed out")

        with self.assertRaises(RuntimeError) as cm:
            generate_with_groq("prompt", "llama-3.1-8b-instant", "gsk_test")

        err_str = str(cm.exception)
        self.assertIn("Groq Network Error", err_str)
        # Should attempt initial request + 2 retries = 3 attempts
        self.assertEqual(mock_post.call_count, 3)

    # -------------------------------------------------------------
    # 6. EMPTY / MALFORMED RESPONSES
    # -------------------------------------------------------------
    @patch("httpx.Client.post")
    def test_malformed_empty_json(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"choices": []}
        mock_post.return_value = mock_resp

        with self.assertRaises(RuntimeError) as cm:
            generate_with_groq("prompt", "llama-3.1-8b-instant", "gsk_test")

        err_str = str(cm.exception)
        self.assertIn("contained no choices", err_str)

    # -------------------------------------------------------------
    # 7. PROVIDER SWITCHING & WRITER NODE ISOLATION
    # -------------------------------------------------------------
    @patch("app.graph.generate_with_groq")
    @patch("app.graph.generate_with_gemini")
    @patch("app.graph.generate_with_openai")
    def test_writer_node_provider_routing(self, mock_openai, mock_gemini, mock_groq):
        mock_groq.return_value = "Groq Output"
        mock_gemini.return_value = "Gemini Output"
        mock_openai.return_value = "OpenAI Output"

        # State 1: Groq
        state_groq = {
            "topic": "AI",
            "research_data": ["data"],
            "provider": "groq",
            "model": "llama-3.1-8b-instant",
            "api_key": "gsk_groq_key"
        }
        res_groq = writer_node(state_groq)
        self.assertEqual(res_groq["blog_post"], "Groq Output")
        mock_groq.assert_called_once()
        mock_gemini.assert_not_called()
        mock_openai.assert_not_called()

        # State 2: Gemini
        mock_groq.reset_mock()
        state_gemini = {
            "topic": "AI",
            "research_data": ["data"],
            "provider": "gemini",
            "model": "gemini-1.5-flash",
            "api_key": "AIza_gemini_key"
        }
        res_gemini = writer_node(state_gemini)
        self.assertEqual(res_gemini["blog_post"], "Gemini Output")
        mock_gemini.assert_called_once()
        mock_groq.assert_not_called()
        mock_openai.assert_not_called()


if __name__ == "__main__":
    unittest.main()
