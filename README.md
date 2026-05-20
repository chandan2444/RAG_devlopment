# NexusRAG — AI-Powered Document Intelligence Platform

> **RAG (Retrieval-Augmented Generation)** pipeline powered by **NVIDIA NIM** (Llama-3.1-70B), **Pinecone** vector database, and a modern **React + FastAPI** full-stack architecture.

![Python](https://img.shields.io/badge/Python-3.10+-blue)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-green)
![React](https://img.shields.io/badge/React-18-61DAFB)
![NVIDIA NIM](https://img.shields.io/badge/NVIDIA-NIM-76B900)
![Pinecone](https://img.shields.io/badge/Pinecone-Serverless-purple)

---

## 🧠 What is this?

NexusRAG lets you upload any documents (PDF, DOCX, TXT, MD) and instantly chat with an AI that answers questions **grounded in your documents** — not hallucinated guesses.

### How it works
```
Document Upload → Text Extraction → Recursive Chunking
    → NVIDIA NIM Embeddings (nv-embedqa-e5-v5, 1024-dim)
        → Pinecone Serverless Index (cosine similarity)
            → Query → Vector Search → Llama-3.1-70B Synthesis
                → Answer + Semantic Source Citations
```

---

## 🚀 Tech Stack

| Layer | Technology |
|-------|-----------|
| **LLM** | Meta Llama-3.1-70B-Instruct via NVIDIA NIM |
| **Embeddings** | nvidia/nv-embedqa-e5-v5 (1024-dim) |
| **Vector DB** | Pinecone Serverless (AWS us-east-1) |
| **Backend** | Python 3.10+ · FastAPI · Uvicorn |
| **Frontend** | React 18 · TypeScript · Vite |
| **HTTP Client** | httpx (proxy-safe OpenAI SDK wrapper) |

---

## ⚙️ Setup

### 1. Clone the repo
```bash
git clone https://github.com/chandan2444/RAG_devlopment.git
cd RAG_devlopment
```

### 2. Backend setup
```bash
cd backend
python3 -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env              # Fill in your API keys
```

### 3. Get your free API keys
- **NVIDIA NIM** → https://build.nvidia.com (free tier, no credit card)
- **Pinecone** → https://app.pinecone.io (free Serverless tier)

Edit `backend/.env`:
```env
NVIDIA_API_KEY=nvapi-your_key_here
PINECONE_API_KEY=your_pinecone_key_here
PINECONE_INDEX_NAME=nexus-rag
```

### 4. Run the backend
```bash
cd backend
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### 5. Run the frontend
```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** 🎉

---

## 📁 Project Structure

```
RAG_project/
├── backend/
│   ├── app/
│   │   ├── main.py          # FastAPI routes
│   │   ├── rag_engine.py    # Core RAG pipeline (chunking, embedding, retrieval)
│   │   └── config.py        # Env variable loader
│   ├── requirements.txt
│   └── .env.example
└── frontend/
    ├── src/
    │   ├── App.tsx           # Main app + state management
    │   ├── components/
    │   │   ├── Header.tsx
    │   │   ├── ConfigPanel.tsx    # API key drawer
    │   │   ├── DocumentUploader.tsx
    │   │   └── ChatContainer.tsx  # Chat UI + source citations
    │   └── index.css         # Design system (glassmorphism dark UI)
    └── package.json
```

---

## 🔑 API Endpoints

| Method | Route | Description |
|--------|-------|-------------|
| `GET` | `/api/health` | Server health check |
| `GET` | `/api/credentials-status` | Check env keys + live vector count |
| `POST` | `/api/validate-keys` | Test NVIDIA + Pinecone keys |
| `POST` | `/api/upload` | Upload & index documents |
| `POST` | `/api/query` | RAG query → AI answer + sources |
| `POST` | `/api/reset` | Clear all vectors from Pinecone |

---

## 📄 License
MIT
