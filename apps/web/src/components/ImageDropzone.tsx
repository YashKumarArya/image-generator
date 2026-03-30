"use client";

import { useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { Upload, ImageIcon } from "lucide-react";

interface Props {
  file: File | null;
  onFileSelect: (file: File) => void;
  previewUrl: string | null;
}

export function ImageDropzone({ file, onFileSelect, previewUrl }: Props) {
  const onDrop = useCallback(
    (accepted: File[]) => {
      if (accepted.length > 0) onFileSelect(accepted[0]);
    },
    [onFileSelect]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { "image/*": [".jpg", ".jpeg", ".png", ".webp"] },
    maxFiles: 1,
    maxSize: 20 * 1024 * 1024,
  });

  return (
    <div
      {...getRootProps()}
      className={`card cursor-pointer border-2 border-dashed transition-colors ${
        isDragActive
          ? "border-brand-400 bg-brand-50"
          : file
          ? "border-green-300 bg-green-50"
          : "border-gray-200 hover:border-brand-300"
      }`}
    >
      <input {...getInputProps()} />

      {previewUrl ? (
        <div className="flex flex-col items-center gap-3">
          <img
            src={previewUrl}
            alt="Preview"
            className="h-48 w-auto rounded-lg object-contain"
          />
          <p className="text-sm text-gray-500">
            {file?.name} &middot;{" "}
            {file ? (file.size / 1024).toFixed(1) + " KB" : ""}
          </p>
          <p className="text-xs text-gray-400">Click or drag to replace</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 py-8">
          {isDragActive ? (
            <Upload className="h-10 w-10 text-brand-500" />
          ) : (
            <ImageIcon className="h-10 w-10 text-gray-300" />
          )}
          <div className="text-center">
            <p className="text-sm font-medium text-gray-700">
              {isDragActive ? "Drop it here" : "Drag & drop an image"}
            </p>
            <p className="mt-1 text-xs text-gray-400">
              JPEG, PNG, WebP &middot; Max 20 MB
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
