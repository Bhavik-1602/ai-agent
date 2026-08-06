# 🚀 AI Agent Assistant

A production-ready, full-stack AI Agent application built with **Next.js 16 (Turbopack)**, **Prisma**, **Supabase PostgreSQL**, **Google Gemini API**, and **Ollama Local**. 

This application provides a premium chat experience similar to ChatGPT/Claude settings, complete with a vector database for long-term memory, voice input capabilities, custom agentic tool execution, and local model support.

---

## 🎨 Key Features

*   **🎙️ Native Microphone Voice Input (Speech-to-Text)**:
    *   Integrates client-side **Web Speech API** directly inside the chat textarea.
    *   No external API keys, limits, or costs. Allows users to dictate prompts which transcribe in real-time.
*   **⚙️ Multi-Provider Settings Panel**:
    *   Sleek settings control panel to configure your default AI Provider: **Google Gemini (Cloud)** or **Ollama (Local)**.
    *   Save configurations in the Supabase PostgreSQL database profile so they persist across devices and apply instantly to all new chats.
*   **🛠️ Custom Agentic Tools**:
    *   **Image Generation**: Native calling of Google's latest **`imagen-4.0-generate-001`** model to create, save, and display pictures.
    *   **Web Search**: Real-time google search integration.
    *   **Calculator**: Mathematical expression evaluation.
    *   **Notes**: Read/write note utilities.
*   **🔄 Seamless Ollama-to-Gemini Fallback**:
    *   If you select Ollama as your provider but your local Ollama server is offline, the chat engine catches the connection failure and automatically reroutes your prompts to **Google Gemini (`gemini-2.0-flash`)** in the background, showing a friendly inline notice:
        `[Info] Local Ollama is offline. Falling back to Google Gemini...`
    *   Settings saving is non-blocking when Ollama is offline, allowing you to configure local models anytime.
*   **🗑️ Cascading History Deletion**:
    *   Hover over any conversation in the sidebar and delete it instantly. Cascading database rules automatically purge all related messages and tool logs.
*   **🧠 Long-Term Memories**:
    *   Automatically extracts key facts from conversations and saves them as 768-dimensional embeddings using `gemini-embedding-001` inside Supabase `pgvector` database for continuous context retrieval.

---

## 🏗️ Architecture Flow

```mermaid
graph TD
    Client[Next.js Client UI] -->|1. Chat/Upload/Settings| API[Next.js API Routes]
    API -->|2. Read/Write Profile & Chats| DB[(Supabase Postgres & pgvector)]
    API -->|3. Query active provider| LLMSelect{Active AI Provider?}
    LLMSelect -->|Gemini Selected| Gemini[Google Gemini Cloud API]
    LLMSelect -->|Ollama Selected| Ollama[Ollama Local Daemon]
    Ollama -->|If Offline Fallback| Gemini
    Gemini -->|Agent Tool Calls| Tools[Web Search / Calculator / Notes / Imagen 4]
    Tools -->|Execute & Return delta| Client
```

---

## ⚙️ Configuration (.env.local)

Create a `.env.local` file in your root folder and configure the following variables:

```ini
# Google Gemini API key
GEMINI_API_KEY=your_gemini_api_key_here

# Local Ollama Daemon Configuration
OLLAMA_URL=http://localhost:11434
OLLAMA_MODEL=gemma3:1b

# Supabase Credentials (Public keys for client-side Auth)
NEXT_PUBLIC_SUPABASE_URL=https://your-supabase-url.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key_here
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_supabase_anon_key_here

# Supabase Service Role Key (Keep private!)
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key_here

# PostgreSQL Database Connections (Prisma ORM)
DATABASE_URL="postgresql://postgres.your-supabase-db:password@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres.your-supabase-db:password@aws-1-ap-south-1.pooler.supabase.com:5432/postgres"
```

---

## 🚀 Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Set Up Database Schema
Apply the database schemas and run Prisma migration files:
```bash
npx prisma db push
```

### 3. Run Ollama Local (Optional)
Ensure Ollama is running on your machine and you have pulled a local model (e.g. Gemma 3 or Qwen 2.5):
```bash
ollama run gemma3:1b
```

### 4. Run Development Server
Start the development server with Next.js Turbopack:
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to experience the AI Agent Assistant!

---

## 📜 Development Scripts

*   `npm run dev`: Boot development server with Next.js Turbopack compiler.
*   `npm run build`: Create an optimized production build (lints, type-checks, and builds pages).
*   `npm run start`: Start the production server.
*   `npx prisma studio`: Open GUI console to browse and edit local/cloud database tables.