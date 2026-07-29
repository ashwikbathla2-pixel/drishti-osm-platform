# Security Notice

This repository is a prototype and is not production-ready by default.

- Never commit `.env` files, API keys, candidate data, evaluator identities, live papers or confidential marking schemes.
- Rotate any credential that has been pasted into chat, logs or screenshots, even if it was never committed.
- The development JWT and CORS defaults must be replaced with explicit production configuration before deployment.
- Use synthetic data for demonstrations.
- A real examination deployment requires object-level authorization testing, independent security review, India-appropriate logging and incident handling, recovery exercises and examination-authority approval.

Please report a suspected repository vulnerability privately through GitHub's security-advisory feature instead of opening a public issue.

