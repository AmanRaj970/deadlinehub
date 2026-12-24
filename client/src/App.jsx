import { useEffect, useState } from "react";
import axios from "axios";

function App() {
    const [message, setMessage] = useState("Connecting...");

    useEffect(() => {
        axios.get("http://localhost:5000/api/health")
            .then((res) => {
                setMessage(res.data.message);
            })
            .catch(() => {
                setMessage("Backend connection failed");
            });
    }, []);

    return (
        <div>
            <h1>DeadlineHub</h1>
            <p>{message}</p>
        </div>
    );
}

export default App;