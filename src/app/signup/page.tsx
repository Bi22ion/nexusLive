"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Upload } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const AVATAR_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

export default function SignUpPage() {
  // Use Next.js router to send users to the dashboard after they join
  const router = useRouter();
  
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [displayName, setDisplayName] = React.useState("");
  const [role, setRole] = React.useState<"viewer" | "host">("viewer");
  const [avatarFile, setAvatarFile] = React.useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = React.useState("");
  const [formError, setFormError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  
  const supabase = createSupabaseBrowserClient();

  React.useEffect(() => {
    if (!avatarPreview) return;
    return () => {
      URL.revokeObjectURL(avatarPreview);
    };
  }, [avatarPreview]);

  const handlePhotoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!AVATAR_TYPES.includes(file.type.toLowerCase())) {
      setFormError("Upload a JPG, PNG or WebP profile photo.");
      event.target.value = "";
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setFormError("Profile photos must be 5 MB or smaller.");
      event.target.value = "";
      return;
    }
    setFormError(null);
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (role === "host" && !avatarFile) {
      setFormError("Creators must upload their own profile photo before going live.");
      return;
    }

    setLoading(true);

    if (!supabase) {
      alert("Unable to initialize Supabase client.");
      setLoading(false);
      return;
    }

    const fallbackName = email.split("@")[0]?.trim() || "creator";
    const trimmedUsername = username.trim() || fallbackName;

    // Attempt to create the user account
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          user_role: role,
          username: trimmedUsername,
          display_name: displayName.trim() || trimmedUsername,
        },
        // We no longer need emailRedirectTo because we aren't sending a confirmation email
      },
    });

    if (error) {
      alert(error.message);
      setLoading(false);
      return;
    }

    if (!data.user) {
      setLoading(false);
      return;
    }

    if (role === "host") {
      if (avatarFile && data.session) {
        try {
          const form = new FormData();
          form.append("file", avatarFile);
          const response = await fetch("/api/creator/avatar", {
            method: "POST",
            body: form,
          });
          const payload = (await response.json().catch(() => ({}))) as {
            error?: string;
          };
          if (!response.ok) {
            alert(
              `${payload.error || "Your photo upload failed."} You can upload it in Studio settings before going live.`
            );
          }
        } catch {
          alert(
            "Your photo upload failed. You can upload it in Studio settings before going live."
          );
        }
      } else if (avatarFile && !data.session) {
        alert(
          "Check your email to confirm your account, then upload your profile photo in Studio settings before going live."
        );
      }
      setLoading(false);
      router.push("/studio");
      return;
    }

    setLoading(false);
    router.push("/");
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-black p-4">
      <div className="w-full max-w-md space-y-8 rounded-3xl border border-white/10 bg-neutral-900 p-8 shadow-2xl">
        <div className="text-center">
          <h2 className="text-3xl font-black italic text-white uppercase tracking-tighter">
            NexusLive Join
          </h2>
          <p className="text-neutral-500 text-xs mt-2 uppercase tracking-widest">
            Create your account to start
          </p>
        </div>

        <form onSubmit={handleSignUp} className="space-y-6">
          {/* Role Selection */}
          <div className="grid grid-cols-2 gap-4">
            <button 
              type="button" 
              onClick={() => setRole("viewer")} 
              className={`p-4 rounded-xl border-2 transition-all font-bold uppercase text-xs tracking-widest ${
                role === "viewer" ? "border-violet-500 bg-violet-500/10 text-white" : "border-white/5 bg-black/20 text-neutral-500"
              }`}
            >
              VIEWER
            </button>
            <button 
              type="button" 
              onClick={() => setRole("host")} 
              className={`p-4 rounded-xl border-2 transition-all font-bold uppercase text-xs tracking-widest ${
                role === "host" ? "border-red-500 bg-red-500/10 text-white" : "border-white/5 bg-black/20 text-neutral-500"
              }`}
            >
              HOST
            </button>
          </div>

          {/* Input Fields */}
          <div className="space-y-4">
            <input 
              type="text" 
              placeholder="Username" 
              aria-label="Username"
              className="w-full rounded-xl bg-black border border-white/10 p-3 text-white focus:border-violet-500 outline-none transition-colors" 
              value={username} 
              onChange={(e) => setUsername(e.target.value)} 
            />
            <input 
              type="text" 
              placeholder="Display name" 
              aria-label="Display name"
              className="w-full rounded-xl bg-black border border-white/10 p-3 text-white focus:border-violet-500 outline-none transition-colors" 
              value={displayName} 
              onChange={(e) => setDisplayName(e.target.value)} 
            />
            <input 
              type="email" 
              placeholder="Email" 
              aria-label="Email"
              className="w-full rounded-xl bg-black border border-white/10 p-3 text-white focus:border-violet-500 outline-none transition-colors" 
              value={email} 
              onChange={(e) => setEmail(e.target.value)} 
              required 
            />
            <input 
              type="password" 
              placeholder="Password" 
              aria-label="Password"
              className="w-full rounded-xl bg-black border border-white/10 p-3 text-white focus:border-violet-500 outline-none transition-colors" 
              value={password} 
              onChange={(e) => setPassword(e.target.value)} 
              required 
            />

            {role === "host" && (
              <div className="rounded-2xl border border-white/10 bg-black/40 p-4">
                <div className="flex items-center gap-4">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-neutral-900">
                    {avatarPreview ? (
                      <img
                        src={avatarPreview}
                        alt="Your profile photo preview"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Upload className="h-5 w-5 text-neutral-500" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="signup-creator-photo"
                      className="block text-[10px] font-black uppercase tracking-[0.2em] text-neutral-400"
                    >
                      Creator profile photo <span className="text-red-400">Required</span>
                    </label>
                    <p className="mt-1 text-[11px] leading-relaxed text-neutral-500">
                      Upload your own photo (JPG, PNG or WebP, up to 5 MB). You need one before you can go live.
                    </p>
                    <input
                      id="signup-creator-photo"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePhotoChange}
                      className="mt-2 block w-full cursor-pointer rounded-xl border border-white/10 bg-black text-xs text-neutral-300 file:mr-3 file:cursor-pointer file:border-0 file:bg-red-600 file:px-4 file:py-2.5 file:text-[10px] file:font-black file:uppercase file:tracking-widest file:text-white hover:file:bg-red-500"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {formError && (
            <p
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs font-semibold text-red-200"
            >
              {formError}
            </p>
          )}

          {/* Submit Button */}
          <button 
            type="submit" 
            disabled={loading} 
            className="w-full rounded-full bg-violet-600 py-4 font-black text-white uppercase tracking-widest text-xs hover:bg-violet-500 transition-all active:scale-[0.98] disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                CREATING...
              </>
            ) : (
              "JOIN NOW"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
