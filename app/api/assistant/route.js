import { handleAssistantRequest } from "@/lib/assistant/engine";

export async function POST(request) {
  return handleAssistantRequest(request, { requireStudentOnly: false });
}
