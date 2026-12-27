import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Survey, SurveyPhoto, api } from "../../api";
import ConfirmInline from "../../components/ConfirmInline";
import FilePicker from "../../components/FilePicker";
import { Card, ErrorMsg, inputCls } from "../../ui";

const MAX = 15 * 1024 * 1024;

/** Photos save as they are added, apart from the form's Save, and freeze with the survey. */
export default function SurveyPhotos({ survey, canEdit }: { survey: Survey; canEdit: boolean }) {
  const qc = useQueryClient();
  const photos = survey.photos ?? [];
  const [removing, setRemoving] = useState<number | null>(null);
  const put = (change: (list: SurveyPhoto[]) => SurveyPhoto[]) =>
    qc.setQueryData<Survey>(["survey", String(survey.id)], (s) => s && { ...s, photos: change(s.photos ?? []) });
  const add = useMutation({
    mutationFn: (file: File) => api<SurveyPhoto>(`/surveys/${survey.id}/photos`, { method: "POST", body: file, headers: { "Content-Type": file.type } }),
    onSuccess: (p) => put((l) => [...l, p]),
  });
  const caption = useMutation({
    mutationFn: ({ id, text }: { id: number; text: string }) => api<SurveyPhoto>(`/survey-photos/${id}`, { method: "PATCH", json: { caption: text.trim() || null } }),
    onSuccess: (p) => put((l) => l.map((x) => (x.id === p.id ? p : x))),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api(`/survey-photos/${id}`, { method: "DELETE" }),
    onSuccess: (_, id) => put((l) => l.filter((x) => x.id !== id)),
    onSettled: () => setRemoving(null),
  });
  return (
    <Card title={`Photos (${photos.length})`}>
      <div className="space-y-3">
        {photos.length === 0 && !canEdit && <p className="text-sm text-slate-500">No photos.</p>}
        {photos.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((p, i) => {
              const name = p.caption || `Photo ${i + 1}`;
              return (
                <li key={p.id} className="space-y-1 text-sm">
                  <a href={`/api/v1/survey-photos/${p.id}`} target="_blank" rel="noreferrer">
                    <img loading="lazy" alt={name} className="aspect-[4/3] w-full rounded border border-slate-200 object-cover" src={`/api/v1/survey-photos/${p.id}`} />
                  </a>
                  {canEdit ? (
                    <>
                      <input aria-label={`Caption for photo ${i + 1}`} className={inputCls} maxLength={200} placeholder="Caption" defaultValue={p.caption ?? ""} onBlur={(e) => { if (e.target.value.trim() !== (p.caption ?? "")) caption.mutate({ id: p.id, text: e.target.value }); }} />
                      {removing === p.id ? (
                        <ConfirmInline danger prompt={`Remove ${name}?`} confirmLabel="Remove photo" onConfirm={() => remove.mutate(p.id)} onCancel={() => setRemoving(null)} />
                      ) : (
                        <button type="button" aria-label={`Remove photo ${i + 1}`} className="min-h-11 text-red-700 hover:underline sm:min-h-0" onClick={() => setRemoving(p.id)}>Remove</button>
                      )}
                    </>
                  ) : p.caption && <p>{p.caption}</p>}
                </li>
              );
            })}
          </ul>
        )}
        {canEdit && <FilePicker accept="image/jpeg,image/png" maxBytes={MAX} value={null} onChange={(f) => { if (f) add.mutate(f); }} label="Add photo" />}
        {add.isPending && <p role="status" className="text-sm">Uploading…</p>}
        <ErrorMsg error={add.error ?? caption.error ?? remove.error} />
      </div>
    </Card>
  );
}
