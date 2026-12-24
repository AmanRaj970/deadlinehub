import classrooms from "./classrooms.js";
import { databaseHealth } from "./src/db-health.js";
import { mountAuth } from "./auth/index.js";
import express from "express";

import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

const app = express();

app.use(cors({
    origin: "http://localhost:5173",
    credentials: true
}));

app.use(express.json());
mountAuth(app);
app.use("/api/classes", classrooms);
app.get("/api/health/db", databaseHealth);
app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "DeadlineHub API is running"
    });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
