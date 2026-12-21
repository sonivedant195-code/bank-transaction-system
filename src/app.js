const express = require("express");
const cookieParser = require("cookie-parser");

const app = express();

app.use(express.json())
app.use(cookieParser())
/**
 * - ROUTES
 */
const authRouter = require("./routes/auth.routes")
const accountRouter = require("./routes/account.route")
const transactionRouter = require("./routes/transaction.routes")
/**
 * - USE ROUTES
 */

app.get("/", (req,res)=> {
    res.send("ledger service is up and running")
})
app.use("/api/auth", authRouter)
app.use("/api/account", accountRouter)
app.use("/api/transaction", transactionRouter)
module.exports = app;