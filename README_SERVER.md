# Server Management Guide

This guide explains how to manage and restart the project's local servers.

## Quick Restart (Windows One-Liner)
Run this in the project root (`N_physics`) to kill everything and start the backend:
```powershell
taskkill /F /IM node.exe ; npm run server
```

## Running the Project
The project requires **two** separate servers to be running simultaneously.

### 1. Backend Server (Logic & Assets)
- **Command:** `npm run server` (or `node src/server/server.js`)
- **Port:** `3000`
- **Purpose:** Handles game logic, physics, and asset processing (height maps, etc.). 
- **Note:** If you visit this port in your browser, it will appear blank/inactive.

### 2. Frontend Server (Vite / Game UI)
- **Command:** `npm run dev`
- **Port:** `5173`
- **Purpose:** Serves the actual game, graphics, and UI.
- **Link:** [http://localhost:5173](http://localhost:5173)

---

## Troubleshooting

### Error: `EADDRINUSE: address already in use :::3000`
This happens when a previous instance of the server didn't close properly.
**Solution:** Run the kill command:
```powershell
taskkill /F /IM node.exe
```

### Error: `Cannot find module ...`
This usually happens if you try to run the server command from the wrong folder.
**Solution:** Always run commands from the project root directory: `D:\soft\N_physics`.

### Blank Screen on Port 3000
This is normal. The game world is only visible on the Vite dev server port (**5173**).
