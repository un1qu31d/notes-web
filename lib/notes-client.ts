// Configures the shared @un1qu31d/notes-sdk client. Import this module from server code
// before calling any SDK function: notes-api has no CORS, so the browser can't call it.
import "server-only"
import { client } from "@un1qu31d/notes-sdk"

const baseUrl = process.env.NEXT_PUBLIC_API_URL

if (!baseUrl) {
  throw new Error("NEXT_PUBLIC_API_URL is not set: point it at the notes API origin, without /api")
}

// The SDK's paths already start with /api, so the base URL is the bare origin.
// A trailing /api is dropped so a URL copied from the API docs still works.
client.setConfig({ baseUrl: baseUrl.replace(/\/+$/, "").replace(/\/api$/, "") })

export { client }
