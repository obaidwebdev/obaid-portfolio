require("dotenv").config();

const express = require("express");
const path = require("path");

const app = express();
const port = process.env.PORT || 3000;

const routes = require("./routes");
// const blogsRouter = require("./routes/blogs");

app.use(express.static(path.join(__dirname, "public")));
app.use("/database", express.static(path.join(__dirname, "database")));

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// app.use("/blogs", blogsRouter);
app.use("/", routes);

app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});

module.exports = app;
