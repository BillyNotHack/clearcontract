"use client";

import { useState } from "react";

interface InlineEditorProps {
  initialText: string;
  onSave: (text: string) => void;
  onCancel: () => void;
  clauseLabel: string;
}

export function InlineEditor({ initialText, onSave, onCancel, clauseLabel }: InlineEditorProps) {
  const [text, setText] = useState(initialText);

  return (
    <div className="mt-3 space-y-2">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="w-full rounded-md border border-gray-300 p-3 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
        rows={4}
        aria-label={`Custom text for ${clauseLabel}`}
      />
      <div className="flex gap-2">
        <button
          onClick={() => onSave(text)}
          className="rounded bg-blue-600 px-3 py-1 text-sm text-white hover:bg-blue-700"
          aria-label={`Save custom text for ${clauseLabel}`}
        >
          Save
        </button>
        <button
          onClick={onCancel}
          className="rounded bg-gray-200 px-3 py-1 text-sm text-gray-700 hover:bg-gray-300"
          aria-label={`Cancel editing ${clauseLabel}`}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
