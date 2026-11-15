# Architectural Specification: Real-Time Operator Connection & Model Discovery Flow

**Authoritative Specification Location:**
`/Users/emamabdullaziz/Desktop/Emo-AI-Gateway/Universal-AI-Gateway-Developer-Pack/01-architecture/REALTIME-OPERATOR-CONNECTION-AND-MODEL-DISCOVERY-FLOW.md`

## Overview

This document specifies the end-to-end architecture for onboarding real upstream AI providers, securely managing credentials via AES-256-GCM Vault, verifying live connectivity, discovering live upstream models, and selectively mapping them to immutable client Virtual Models.

### Key Requirements Addressed:
1. **No Fake/Mock Providers**: Zero synthetic models or static catalogs when live calls fail. Truthful fail-closed error reporting.
2. **Real Active Connections**: Authenticated live test probes to upstream endpoints (Groq, OpenRouter, Google Gemini, NVIDIA NIM, KiosAPI).
3. **Real Upstream Discovery**: Direct model discovery from upstream JSON responses, categorizing and storing models internally in `real-model-inventory`.
4. **Selective Model Mapping**: Operator selects exact models via checkboxes and maps them to Virtual Models (`EMO-Spark`, `EMO-Code`, `EMO-Vision`, `EMO-Multi`).
5. **Seamless Operator Wizard**: 5-step unified flow handling provider selection, vault key entry/selection, active connection verification, live discovery, and virtual model deployment.
