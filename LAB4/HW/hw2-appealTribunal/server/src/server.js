const { createApp } = require("./app");

const port = Number(process.env.PORT) || 4182;

if (require.main === module) {
    const server = createApp().listen(port, () => {
        console.log(`Appeal tribunal API on http://localhost:${port}`);
    });
    server.on("error", (error) => {
        console.error("Failed to start API:", error.message);
        process.exit(1);
    });
}
