import React from 'react';
import { Compass, AlertTriangle, FileText, ArrowRight } from 'lucide-react';
import type { FieldNote, NoteLink, ProjectFolder } from '../types/fieldnotes';
import { getMemberColorInProject } from '../utils/memberColors';

interface TeamDigestViewProps {
  project: ProjectFolder;
  notes: FieldNote[];
  links: NoteLink[];
  onOpenNote: (noteId: string) => void;
}

export const TeamDigestView: React.FC<TeamDigestViewProps> = ({
  project,
  notes,
  links,
  onOpenNote,
}) => {
  const faultLines = links.filter(
    (l) =>
      l.status !== 'rejected' &&
      (l.relation_label === 'berkontradiksi' ||
        l.status === 'intentionally_unresolved')
  );

  return (
    <div className="space-y-6">
      {/* Collective Positionality Banner */}
      <div className="bg-[#FAF8F3] border border-[#DCD5C7] rounded-lg p-5">
        <div className="flex items-start justify-between gap-4 mb-4">
          <h3 className="text-sm font-semibold text-[#221F1B] flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#C85A32]" />
            Anggota & Fokus Amatan
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {project.members.map((member) => {
            const memberNotes = notes.filter((n) => n.author_id === member.user_id);
            const allMemberTags = Array.from(
              new Set(memberNotes.flatMap((n) => n.tags))
            );
            const countByType = {
              observasi: memberNotes.filter((n) => n.note_type === 'observasi').length,
              wawancara: memberNotes.filter((n) => n.note_type === 'wawancara').length,
              artefak: memberNotes.filter((n) => n.note_type === 'artefak').length,
              field_insight: memberNotes.filter((n) => n.note_type === 'field_insight').length,
            };

            return (
              <div
                key={member.user_id}
                className="p-4 rounded-md bg-[#F4F1EA] border border-[#DCD5C7] flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-8 h-8 rounded-full text-xs font-ethno-mono font-semibold text-white flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: getMemberColorInProject(
                          project.members,
                          member.user_id,
                          member.color_hex
                        ),
                      }}
                    >
                      {member.initials}
                    </span>
                    <div>
                      <div className="text-sm font-semibold text-[#221F1B]">
                        {member.full_name}
                      </div>
                      <div className="text-[11px] font-ethno-mono text-[#6E665B]">
                        {member.institution} · {member.role.toUpperCase()}
                      </div>
                    </div>
                  </div>

                  {member.theoretical_lens && (
                    <div className="p-2.5 rounded bg-[#FAF8F3] border-l-2 border-[#2B5B84] text-xs">
                      <span className="text-[10px] font-semibold uppercase text-[#6E665B] block mb-0.5">
                        Lensa Teoritis Dominan (My Lens):
                      </span>
                      <span className="font-ethno-serif text-[#221F1B]">
                        {member.theoretical_lens}
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-ethno-mono text-[#3D3831]">
                    <span className="px-2 py-0.5 rounded bg-[#FAF8F3] border border-[#DCD5C7]">
                      {countByType.observasi} Obs
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#FAF8F3] border border-[#DCD5C7]">
                      {countByType.wawancara} Wwc
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#FAF8F3] border border-[#DCD5C7]">
                      {countByType.artefak} Art
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#FAF8F3] border border-[#DCD5C7]">
                      {countByType.field_insight} Ins
                    </span>
                  </div>

                  <div>
                    <div className="text-[10px] font-semibold uppercase text-[#6E665B] mb-1">
                      Topik yang Dicatat:
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {allMemberTags.length > 0 ? (
                        allMemberTags.map((t) => (
                          <span
                            key={t}
                            className="px-2 py-0.5 rounded bg-[#EAE5D9] text-[#221F1B] text-[10px] font-ethno-mono"
                          >
                            #{t}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-[#6E665B] italic">
                          Belum ada tag topik
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Member's Notes Quick Links */}
                <div className="pt-2.5 border-t border-[#DCD5C7] space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase text-[#6E665B]">
                    Catatan Terkini ({memberNotes.length}):
                  </div>
                  {memberNotes.map((mn) => (
                    <button
                      key={mn.id}
                      type="button"
                      onClick={() => onOpenNote(mn.id)}
                      className="w-full text-left px-2.5 py-1.5 rounded bg-[#FAF8F3] hover:bg-[#EAE5D9] border border-[#DCD5C7] text-xs flex items-center justify-between gap-2 transition"
                    >
                      <span className="truncate font-medium text-[#221F1B]">
                        {mn.title}
                      </span>
                      <ArrowRight className="w-3 h-3 text-[#6E665B] shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Fault Lines & Tension Log */}
      <div className="bg-[#FAF8F3] border border-[#DCD5C7] rounded-lg p-5">
        <div className="flex items-center gap-2 mb-3">
          <AlertTriangle className="w-4 h-4 text-[#B83A3A]" />
          <h3 className="text-sm font-semibold text-[#221F1B]">
            Kontradiksi Data
          </h3>
        </div>

        {faultLines.length === 0 ? (
          <div className="p-4 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-xs text-[#6E665B]">
            Belum ada relasi kontradiksi di folder ini.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {faultLines.map((fl) => {
              const src = notes.find((n) => n.id === fl.source_note_id);
              const tgt = notes.find((n) => n.id === fl.target_note_id);
              if (!src || !tgt) return null;
              return (
                <div
                  key={fl.id}
                  className="p-3.5 rounded-md bg-[#F4F1EA] border-l-4 border-[#B83A3A] space-y-2"
                >
                  <div className="flex items-center justify-between text-[11px] font-ethno-mono">
                    <span className="px-2 py-0.5 rounded bg-[#F9E3E3] text-[#B83A3A] font-semibold uppercase">
                      {fl.relation_label} · {fl.status}
                    </span>
                    <span className="text-[#6E665B]">
                      {src.author_name.split(' ')[0]} vs {tgt.author_name.split(' ')[0]}
                    </span>
                  </div>
                  <p className="text-xs font-ethno-serif text-[#221F1B]">
                    {fl.rationale}
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenNote(src.id)}
                      className="text-[11px] underline text-[#2B5B84] flex items-center gap-1"
                    >
                      <FileText className="w-3 h-3" /> Baca Catatan {src.author_name.split(' ')[0]}
                    </button>
                    <span className="text-[#6E665B]">·</span>
                    <button
                      type="button"
                      onClick={() => onOpenNote(tgt.id)}
                      className="text-[11px] underline text-[#2B5B84] flex items-center gap-1"
                    >
                      <FileText className="w-3 h-3" /> Baca Catatan {tgt.author_name.split(' ')[0]}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
