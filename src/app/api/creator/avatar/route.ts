import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const AVATAR_BUCKET = "avatars";
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const AVATAR_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function hasValidSignature(bytes: Uint8Array, mime: string): boolean {
  if (bytes.length < 12) return false;
  if (mime === "image/png") {
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  }
  if (mime === "image/jpeg" || mime === "image/jpg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8;
  }
  if (mime === "image/webp") {
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

async function ensureAvatarBucket(admin: SupabaseClient): Promise<void> {
  const { data: existing } = await admin.storage.getBucket(AVATAR_BUCKET);
  if (existing) return;

  const { error } = await admin.storage.createBucket(AVATAR_BUCKET, {
    public: true,
    fileSizeLimit: MAX_AVATAR_BYTES,
    allowedMimeTypes: Object.keys(AVATAR_TYPES),
  });

  if (error && !/already exists|duplicate/i.test(error.message)) {
    throw error;
  }
}

function previousObjectPath(url: string | null | undefined): string | null {
  if (!url) return null;
  const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/`;
  const index = url.indexOf(marker);
  if (index === -1) return null;
  const encoded = url.slice(index + marker.length).split("?")[0];
  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) {
      return NextResponse.json(
        { error: "Sign in to upload your profile photo." },
        { status: 401 }
      );
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: "Profile photo uploads are temporarily unavailable." },
        { status: 503 }
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: "Could not read the uploaded photo." }, { status: 400 });
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Choose a profile photo to upload." }, { status: 400 });
    }

    const mime = file.type.toLowerCase();
    const extension = AVATAR_TYPES[mime];
    if (!extension) {
      return NextResponse.json(
        { error: "Upload a JPG, PNG or WebP photo." },
        { status: 415 }
      );
    }
    if (file.size === 0) {
      return NextResponse.json({ error: "The uploaded photo is empty." }, { status: 400 });
    }
    if (file.size > MAX_AVATAR_BYTES) {
      return NextResponse.json(
        { error: "Profile photos must be 5 MB or smaller." },
        { status: 413 }
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!hasValidSignature(bytes, mime)) {
      return NextResponse.json(
        { error: "That file does not look like a valid image." },
        { status: 415 }
      );
    }

    await ensureAvatarBucket(admin);

    const user = auth.user;
    const { data: profile } = await admin
      .from("profiles")
      .select("username, display_name, avatar_url")
      .eq("id", user.id)
      .maybeSingle();

    const objectPath = `${user.id}/avatar-${Date.now()}.${extension}`;
    const { error: uploadError } = await admin.storage
      .from(AVATAR_BUCKET)
      .upload(objectPath, bytes, {
        contentType: mime,
        cacheControl: "31536000",
        upsert: true,
      });

    if (uploadError) {
      console.error("[creator/avatar] upload failed", uploadError);
      return NextResponse.json(
        { error: "Could not store your profile photo. Please try again." },
        { status: 502 }
      );
    }

    const {
      data: { publicUrl },
    } = admin.storage.from(AVATAR_BUCKET).getPublicUrl(objectPath);

    const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
    const metadataUsername =
      typeof metadata.username === "string" ? metadata.username.trim() : "";
    const metadataDisplayName =
      typeof metadata.display_name === "string" ? metadata.display_name.trim() : "";
    const username =
      profile?.username?.trim() || metadataUsername || `user_${user.id.slice(0, 8)}`;
    const displayName =
      profile?.display_name?.trim() || metadataDisplayName || username;

    const { error: profileError } = await admin.from("profiles").upsert(
      {
        id: user.id,
        username,
        display_name: displayName,
        avatar_url: publicUrl,
      },
      { onConflict: "id" }
    );

    if (profileError) {
      console.error("[creator/avatar] profile update failed", profileError);
      await admin.storage.from(AVATAR_BUCKET).remove([objectPath]).catch(() => undefined);
      return NextResponse.json(
        { error: "Could not save your profile photo. Please try again." },
        { status: 500 }
      );
    }

    // Keep the creator directory row in sync when one exists for this account.
    await admin
      .from("creators")
      .update({ avatar_url: publicUrl })
      .eq("user_id", user.id)
      .then(
        () => undefined,
        () => undefined
      );
    await admin
      .from("creators")
      .update({ avatar_url: publicUrl })
      .eq("id", user.id)
      .then(
        () => undefined,
        () => undefined
      );

    const oldPath = previousObjectPath(profile?.avatar_url);
    if (oldPath && oldPath !== objectPath) {
      await admin.storage.from(AVATAR_BUCKET).remove([oldPath]).catch(() => undefined);
    }

    return NextResponse.json(
      { avatarUrl: publicUrl },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[creator/avatar] failed", error);
    const message =
      error instanceof Error && /bucket/i.test(error.message)
        ? "Profile photo storage is not ready yet. Please try again."
        : "Could not upload your profile photo. Please try again.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
