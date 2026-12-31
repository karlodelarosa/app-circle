import { Heart, ImagePlus, MessageSquareText, Send, X } from "lucide-react";
import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useCircles } from "../AppContext";
import { getErrorMessage } from "../lib/errors";
import { validateFeedPhotos } from "../lib/images";
import { growthChanged } from "../lib/growthEvents";
import { supabase } from "../lib/supabase";
import { createFeedPost, uploadFeedPhotos } from "../services/feed";
import type { CommunityFeedItem, FeedAudience } from "../types";
import { Link } from "react-router-dom";
import { completeChallenge, type ChallengeCompletion, type ChallengeContext } from "../services/challengeCompletion";
import { demoChallengePhotos, saveDemoChallengePost } from "../lib/demoChallenges";
import type { WeeklyChallenge } from "../types/challenges";
import { Avatar } from "./Avatar";

export function FeedComposer({ onCreated, onPrayer, challenge, onChallengeCreated, onCancel }: {
  onCreated: (item?: CommunityFeedItem) => void; onPrayer: () => void;
  challenge?: { mission: WeeklyChallenge; circles: ChallengeContext['circles']; now: number };
  onChallengeCreated?: (completion: ChallengeCompletion) => void; onCancel?: () => void;
}) {
  const { data, demoMode } = useCircles();
  const [expanded, setExpanded] = useState(Boolean(challenge));
  const [body, setBody] = useState("");
  const initialCircle = challenge?.circles.find((circle) => circle.id === data?.group?.id)?.id ?? challenge?.circles[0]?.id ?? "";
  const [participatingCircle, setParticipatingCircle] = useState(initialCircle);
  const [audience, setAudience] = useState(challenge ? initialCircle : "organization");
  const [photos, setPhotos] = useState<Array<{ file: File; altText: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const publishing = useRef(false);
  const uploadedAttempt = useRef<{ files: typeof photos; uploaded: Awaited<ReturnType<typeof uploadFeedPhotos>> }>();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const expansionHeight = useRef<number | null>(null);

  useLayoutEffect(() => {
    const form = formRef.current;
    const fromHeight = expansionHeight.current;
    expansionHeight.current = null;
    if (!expanded || !form || fromHeight === null || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const animation = form.animate?.([
      { height: `${fromHeight}px`, overflow: "hidden" },
      { height: `${form.offsetHeight}px`, overflow: "hidden" },
    ], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
    return () => animation?.cancel();
  }, [expanded]);

  const expandComposer = () => {
    if (expanded) return;
    expansionHeight.current = formRef.current?.getBoundingClientRect().height ?? null;
    setExpanded(true);
  };
  if (!data) return null;

  const choosePhotos = (files: File[]) => {
    try {
      const next = [...photos, ...files];
      validateFeedPhotos(next.map((photo) => "file" in photo ? photo.file : photo));
      setError("");
      setPhotos(next.map((photo) => "file" in photo ? photo : ({ file: photo, altText: "" })));
    } catch (cause) {
      setError(getErrorMessage(cause, "Those photos could not be added."));
    }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (publishing.current) return;
    const value = body.trim();
    if (challenge && (!value || !participatingCircle || !data.currentUser.personId)) {
      setError("Write your story and choose a Circle you belong to."); return;
    }
    if (challenge?.mission.requiresPhoto && !photos.length) { setError("Add a photo to complete this challenge."); return; }
    if (!value && !photos.length) return;
    if (photos.some((photo) => !photo.altText.trim())) {
      setError("Describe each photo before sharing.");
      return;
    }
    const scope: FeedAudience = audience === "organization" ? "organization" : "circle";
    publishing.current = true;
    setBusy(true);
    setError("");
    try {
      if (challenge) {
        let completion: ChallengeCompletion;
        if (demoMode || !supabase) {
          const id = crypto.randomUUID();
          const post = saveDemoChallengePost(data.organization.id, {
            id, sourceId: id, type: "post", audience: scope, groupId: scope === "circle" ? participatingCircle : undefined,
            destinationName: scope === "circle" ? challenge.circles.find((circle) => circle.id === participatingCircle)!.name : "Entire organization",
            authorPersonId: data.currentUser.personId, authorName: data.currentUser.fullName, authorAvatarUrl: data.currentUser.avatarUrl,
            body: value, createdAt: new Date().toISOString(), photos: await demoChallengePhotos(photos), challengeCircleId: participatingCircle,
            challenge: { id: challenge.mission.id, week: challenge.mission.week, title: challenge.mission.title, requiresPhoto: challenge.mission.requiresPhoto, late: challenge.now >= Date.parse(challenge.mission.endsAt) },
            comments: [], commentCount: 0, likeCount: 0, likedByMe: false, canEdit: true, canModerate: data.currentUser.role === "admin",
          });
          completion = { feedItemId: post.id, completedAt: post.createdAt, suspended: Boolean(post.isHidden), late: Boolean(post.challenge?.late) };
        } else {
          if (uploadedAttempt.current?.files !== photos) uploadedAttempt.current = { files: photos, uploaded: await uploadFeedPhotos(supabase, data.organization.id, data.currentUser.personId!, photos, "challenges") };
          completion = await completeChallenge(supabase, { challengeId: challenge.mission.id, participatingCircleId: participatingCircle, audience: scope, body: value, photos: uploadedAttempt.current.uploaded });
        }
        window.dispatchEvent(new Event("circles:challenge-change"));
        onChallengeCreated?.(completion);
        return;
      }
      if (demoMode || !supabase) {
        onCreated({
          id: crypto.randomUUID(), type: "post", sourceId: crypto.randomUUID(), audience: scope,
          groupId: scope === "circle" ? audience : undefined,
          destinationName: scope === "organization" ? "Entire organization" : data.groups.find((group) => group.id === audience)?.name || "Circle",
          authorPersonId: data.currentUser.personId, authorName: data.currentUser.fullName,
          authorAvatarUrl: data.currentUser.avatarUrl, body: value, createdAt: new Date().toISOString(),
          photos: [], comments: [], commentCount: 0, likeCount: 0, likedByMe: false, canEdit: true, canModerate: data.currentUser.role === "admin",
        });
      } else {
        const uploaded = await uploadFeedPhotos(supabase, data.organization.id, data.currentUser.personId!, photos);
        await createFeedPost(supabase, {
          organizationId: data.organization.id,
          authorPersonId: data.currentUser.personId!,
          audience: scope,
          groupId: scope === "circle" ? audience : undefined,
          body: value,
          photos: uploaded,
        });
        onCreated();
      }
      growthChanged({ kind: "post" });
      setBody("");
      setExpanded(false);
      setAudience("organization");
      setPhotos([]);
      if (inputRef.current) inputRef.current.value = "";
    } catch (cause) {
      setError(getErrorMessage(cause, "Your update could not be shared."));
    } finally {
      publishing.current = false;
      setBusy(false);
    }
  };

  return (
    <form
      ref={formRef}
      className={`feed-composer paper-panel ${expanded ? "p-4 sm:p-6" : "p-3 sm:p-4"}`}
      data-expanded={expanded}
      onSubmit={submit}
      onBlur={(event) => {
        if (!challenge && !event.currentTarget.contains(event.relatedTarget)) setExpanded(false);
      }}
      aria-label="Create a community post"
    >
      {challenge && <div className="mb-4 rounded-xl bg-parchment p-4"><Link className="text-sm font-medium text-olive hover:underline" to={`/challenges/${challenge.mission.id}`}>Weekly Challenge · Week {String(challenge.mission.week).padStart(2, "0")} · {challenge.mission.title}</Link><p className="mt-2 text-sm leading-6 text-muted">{challenge.mission.mission}</p><label className="field-label mt-3 text-xs">Participating Circle<select className="field mt-1" value={participatingCircle} disabled={busy} onChange={(event) => { setParticipatingCircle(event.target.value); if (audience !== "organization") setAudience(event.target.value); }}>{challenge.circles.map((circle) => <option key={circle.id} value={circle.id}>{circle.name}</option>)}</select></label></div>}
      <fieldset disabled={busy} className="min-w-0">
      <div className={expanded ? "" : "flex items-center gap-3"}>
      <div className={`flex items-center gap-3 ${expanded ? "border-b border-line pb-4" : ""}`}>
        <Avatar person={data.currentUser} />
        {expanded && <div className="min-w-0 flex-1">
          <p className="mb-1 font-semibold text-ink">{data.currentUser.fullName}</p>
          <select className="max-w-full rounded-full border border-line bg-paper px-3 py-1.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-sage" aria-label="Post audience" value={audience} onChange={(event) => setAudience(event.target.value)}>
            <option value="organization">Entire organization</option>
            {(challenge ? challenge.circles.filter((circle) => circle.id === participatingCircle) : data.groups).map((group) => <option value={group.id} key={group.id}>{group.name}</option>)}
          </select>
        </div>}
      </div>
      <label className="sr-only" htmlFor="feed-update">Share an update</label>
      <textarea ref={textareaRef} id="feed-update" rows={expanded ? 7 : 1} onFocus={expandComposer} onClick={expandComposer} className={expanded ? "mt-4 block min-h-56 w-full resize-y rounded-lg border-0 bg-transparent p-4 text-ink placeholder:text-muted focus:outline-none" : "h-11 min-h-11 min-w-0 flex-1 resize-none overflow-hidden rounded-lg border-0 bg-transparent px-2 py-2.5 text-ink placeholder:text-muted focus:outline-none"} maxLength={5000} value={body} onChange={(event) => { setBody(event.target.value); setExpanded(true); }} placeholder={challenge ? "Share your experience with your Circle…" : "Share something with your community…"} />
      {!expanded && <button type="button" className="composer-photo-button" aria-label="Add photos to your post" onClick={() => { expandComposer(); textareaRef.current?.focus(); }}><ImagePlus size={22} aria-hidden="true" /></button>}
      </div>
      {expanded && photos.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {photos.map((photo, index) => (
            <div className="relative" key={`${photo.file.name}-${index}`}>
              <label className="field-label">
                Describe {photo.file.name}
                <input className="field pr-10" maxLength={300} required value={photo.altText} onChange={(event) => setPhotos((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, altText: event.target.value } : item))} />
              </label>
              <button type="button" className="absolute bottom-2 right-2 p-2 text-muted hover:text-ink" aria-label={`Remove ${photo.file.name}`} onClick={() => setPhotos((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X size={15} /></button>
            </div>
          ))}
        </div>
      )}
      {expanded && <div className="mt-4 border-t border-line">
        <div className="flex items-center justify-between gap-3 py-3">
          <button className="secondary-button" type="button" disabled={photos.length >= 4} onClick={() => inputRef.current?.click()}>
            <ImagePlus size={20} /> Add photos
          </button>
          <input ref={inputRef} className="sr-only" aria-label="Choose photos" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => { choosePhotos(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
          <button className="primary-button justify-center" disabled={busy || (!body.trim() && !photos.length) || Boolean(challenge && !participatingCircle)}>
            {photos.length ? <MessageSquareText size={16} /> : <Send size={16} />} {busy ? "Sharing…" : challenge ? "Share & complete challenge" : "Post update"}
          </button>
        </div>
        {!challenge && <button className="flex w-full items-center gap-3 border-t border-line pt-3 text-left text-ink hover:text-sage" type="button" onClick={onPrayer}>
          <Heart size={22} /> Add to prayer requests
          <span aria-hidden="true" className="ml-auto text-xl">›</span>
        </button>}
        {challenge && onCancel && <button type="button" className="secondary-button mb-3" disabled={busy} onClick={onCancel}>Cancel</button>}
      </div>}
      {error && <p className="form-error mt-3" role="alert">{error}</p>}
      </fieldset>
    </form>
  );
}
