import mammoth from "mammoth";

export interface DocxWorkerRequest {
  fileBuffer: ArrayBuffer;
}

export interface DocxWorkerResponse {
  text: string;
  html: string;
  messages: string[];
}

self.onmessage = async (event: MessageEvent<DocxWorkerRequest>) => {
  try {
    const { fileBuffer } = event.data;

    const result = await mammoth.extractRawText({ arrayBuffer: fileBuffer });
    const htmlResult = await mammoth.convertToHtml({ arrayBuffer: fileBuffer });

    const response: DocxWorkerResponse = {
      text: result.value,
      html: htmlResult.value,
      messages: result.messages.map((m) => m.message),
    };

    self.postMessage(response);
  } catch (error) {
    self.postMessage({
      error:
        error instanceof Error ? error.message : "Unknown DOCX parsing error",
    });
  }
};
