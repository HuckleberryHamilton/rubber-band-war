import { handleDuel } from "../lib/http.js";

export async function GET(request) {
  return handleDuel(request);
}

export async function POST(request) {
  return handleDuel(request);
}
