"use client";

interface DocumentViewerProps {
  text: string;
  fileName: string;
}

export function DocumentViewer({ text, fileName }: DocumentViewerProps) {
  const paragraphs = text.split(/\n\n+/).filter(Boolean);

  return (
    <div className="h-full overflow-y-auto bg-white p-6">
      <h2 className="mb-4 text-lg font-semibold text-gray-900">{fileName}</h2>
      <div className="space-y-3">
        {paragraphs.map((p, i) => (
          <p key={i} className="text-sm leading-relaxed text-gray-700 whitespace-pre-wrap">
            {p}
          </p>
        ))}
      </div>
    </div>
  );
}
