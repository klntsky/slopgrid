import { Plus } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import {
  maxSkillRepositories,
  type SkillRepository,
  type SkillSettings,
} from "../../shared/skills";
import {
  ValidationFeedback,
  ValidationField,
  ValidationScope,
} from "./validation-feedback";
import { DeleteInputButton } from "./deletable-input";
import "./skills-section.css";

export function SkillsEditor({
  skills,
  imageOutput,
  showBranchSuggestion,
  revisionVariables,
  onChange,
}: {
  skills: SkillSettings | undefined;
  imageOutput: boolean;
  showBranchSuggestion: boolean;
  revisionVariables: string;
  onChange: (skills: SkillSettings) => void;
}) {
  const editor = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const id = useId();
  const imageHintId = imageOutput ? `${id}-image-hint` : undefined;
  const focusRepository = useRef<number | undefined>(undefined);
  const repositoryCount = skills?.repositories.length ?? 0;
  useLayoutEffect(() => {
    const index = focusRepository.current;
    if (index === undefined) return;
    focusRepository.current = undefined;
    const url = editor.current?.querySelectorAll<HTMLInputElement>(
      '.skills-repository input[inputmode="url"]',
    )[index];
    (url ?? addButton.current)?.focus();
  }, [repositoryCount]);

  function addRepository() {
    focusRepository.current = repositoryCount;
    onChange({
      context: skills?.context ?? "include",
      repositories: [
        ...(skills?.repositories ?? []),
        { url: "", revision: "", folder: "skills" },
      ],
    });
  }

  function removeRepository(index: number) {
    if (!skills) return;
    focusRepository.current = index;
    const repositories = skills.repositories.filter((_, i) => i !== index);
    onChange({ ...skills, repositories });
  }

  function updateRepository(index: number, change: Partial<SkillRepository>) {
    if (!skills) return;
    onChange({
      ...skills,
      repositories: skills.repositories.map((repository, i) =>
        i === index ? { ...repository, ...change } : repository,
      ),
    });
  }

  return (
    <div className="skills-editor" ref={editor}>
      {skills && repositoryCount > 0 && (
        <>
          <div className="skills-context">
            <ValidationField path={["context"]}>
              {(validation) => (
                <label>
                  Skill context
                  <select
                    {...validation}
                    aria-describedby={
                      [validation["aria-describedby"], imageHintId]
                        .filter(Boolean)
                        .join(" ") || undefined
                    }
                    value={skills.context}
                    onChange={(event) =>
                      onChange({
                        ...skills,
                        context: event.target.value as SkillSettings["context"],
                      })
                    }
                  >
                    <option value="include">Include every skill</option>
                    <option value="on-demand" disabled={imageOutput}>
                      Load on demand
                    </option>
                  </select>
                </label>
              )}
            </ValidationField>
            {imageHintId && (
              <p id={imageHintId} className="hint">
                Image outputs do not support loading skills on demand.
              </p>
            )}
          </div>
          <ValidationScope path={["repositories"]}>
            <ul className="skills-repositories" role="list">
              {skills.repositories.map((repository, index) => {
                const savedBranch = showBranchSuggestion && repository.branch;
                const revisionHintId = revisionVariables
                  ? `${id}-revision-${index}-hint`
                  : undefined;
                return (
                  <ValidationScope key={index} path={[index]}>
                    <li className="skills-repository">
                      <div>
                        <div className="skills-repository-fields">
                          <div>
                            <ValidationField path={["url"]}>
                              {(validation) => (
                                <label>
                                  GitHub repository URL
                                  <input
                                    inputMode="url"
                                    spellCheck={false}
                                    {...validation}
                                    placeholder="https://github.com/owner/repository"
                                    value={repository.url}
                                    onChange={(event) =>
                                      updateRepository(index, {
                                        url: event.target.value,
                                        branch: undefined,
                                      })
                                    }
                                  />
                                </label>
                              )}
                            </ValidationField>
                          </div>
                          <div>
                            <ValidationField path={["revision"]}>
                              {(validation) => (
                                <label>
                                  Revision
                                  <input
                                    {...validation}
                                    aria-describedby={
                                      [
                                        validation["aria-describedby"],
                                        revisionHintId,
                                      ]
                                        .filter(Boolean)
                                        .join(" ") || undefined
                                    }
                                    spellCheck={false}
                                    placeholder="Default branch"
                                    value={repository.revision}
                                    onChange={(event) =>
                                      updateRepository(index, {
                                        revision: event.target.value,
                                      })
                                    }
                                  />
                                </label>
                              )}
                            </ValidationField>
                            {revisionHintId && (
                              <p
                                id={revisionHintId}
                                className="hint skills-revision-hint"
                              >
                                Variables: {revisionVariables}
                              </p>
                            )}
                            {savedBranch &&
                              savedBranch !== repository.revision && (
                                <button
                                  type="button"
                                  className="text-button skills-branch"
                                  onClick={() =>
                                    updateRepository(index, {
                                      revision: savedBranch,
                                    })
                                  }
                                >
                                  Use saved branch {savedBranch}
                                </button>
                              )}
                            <ValidationFeedback path={["branch"]} />
                          </div>
                          <div>
                            <ValidationField path={["folder"]}>
                              {(validation) => (
                                <label>
                                  Subfolder
                                  <input
                                    {...validation}
                                    spellCheck={false}
                                    placeholder="Repository root"
                                    value={repository.folder}
                                    onChange={(event) =>
                                      updateRepository(index, {
                                        folder: event.target.value,
                                      })
                                    }
                                  />
                                </label>
                              )}
                            </ValidationField>
                          </div>
                        </div>
                        <ValidationFeedback />
                      </div>
                      <DeleteInputButton
                        label="Remove skill repository"
                        onRemove={() => removeRepository(index)}
                      />
                    </li>
                  </ValidationScope>
                );
              })}
            </ul>
            <ValidationFeedback />
          </ValidationScope>
        </>
      )}
      <button
        type="button"
        className="skills-add"
        ref={addButton}
        disabled={repositoryCount >= maxSkillRepositories}
        onClick={addRepository}
      >
        <Plus size={16} aria-hidden="true" />
        Add skill repository
      </button>
      <ValidationFeedback />
    </div>
  );
}
