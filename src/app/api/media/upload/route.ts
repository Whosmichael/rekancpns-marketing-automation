import { NextRequest, NextResponse } from "next/server";
import { saveMediaFile } from "@/lib/storage";

const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB
const ALLOWED_PREFIXES = ["image/", "video/"];

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const files = formData.getAll("files");
    const singleFile = formData.get("file");

    const fileList: File[] = [];
    for (const item of [...files, singleFile]) {
      if (item instanceof File) fileList.push(item);
    }

    if (fileList.length === 0) {
      return NextResponse.json({ error: "Tidak ada file yang di-upload." }, { status: 400 });
    }

    const uploaded = [];
    for (const file of fileList) {
      if (!ALLOWED_PREFIXES.some((prefix) => file.type.startsWith(prefix))) {
        return NextResponse.json(
          { error: `Format file tidak didukung: ${file.name} (${file.type})` },
          { status: 400 }
        );
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        return NextResponse.json(
          { error: `Ukuran file ${file.name} melebihi batas 100MB.` },
          { status: 400 }
        );
      }

      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const saved = await saveMediaFile({
        buffer,
        filename: file.name,
        mimeType: file.type,
      });

      uploaded.push({
        kind: file.type.startsWith("video/") ? ("video" as const) : ("image" as const),
        filename: file.name,
        mimeType: file.type,
        sizeBytes: saved.sizeBytes,
        storageDriver: saved.storageDriver,
        storageKey: saved.storageKey,
        publicUrl: saved.publicUrl,
        altText: "",
      });
    }

    return NextResponse.json({ files: uploaded }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload gagal" },
      { status: 500 }
    );
  }
}
