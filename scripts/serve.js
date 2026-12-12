import express from 'express'
import { fileURLToPath } from 'node:url'

const app = express()
const port = Number(process.env.PORT || 43001)
app.use(express.static(fileURLToPath(new URL('../docs/', import.meta.url))))
app.listen(port, () => console.log(`WebUI 工具箱 http://localhost:${port}/`))
