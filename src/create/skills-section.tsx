import { Plus } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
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
import "./skills-section.css";

export function SkillsSection({
  sectionNumber,
  skills,
  imageOutput,
  showBranchSuggestion,
  onChange,
}: {
  sectionNumber: number;
  skills: SkillSettings | undefined;
  imageOutput: boolean;
  showBranchSuggestion: boolean;
  onChange: (skills: SkillSettings | undefined) => void;
}) {
  const section = useRef<HTMLElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const focusRepository = useRef<number | undefined>(undefined);
  const repositoryCount = skills?.repositories.length ?? 0;
  useLayoutEffect(() => {
    const index = focusRepository.current;
    if (index === undefined) return;
    focusRepository.current = undefined;
    const url = section.current?.querySelectorAll<HTMLInputElement>(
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
    onChange(repositories.length ? { ...skills, repositories } : undefined);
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
    <section ref={section} aria-labelledby="skills-heading">
      <div className="section-heading">
        <span className="number">{String(sectionNumber).padStart(2, "0")}</span>
        <h2 id="skills-heading">Skills</h2>
      </div>
      <p className="hint">Add GitHub repositories that contain Agent Skills.</p>
      <ValidationScope path={["skills"]}>
        {skills && (
          <>
            <div className="skills-context">
              <ValidationField path={["context"]}>
                {(validation) => (
                  <label>
                    Skill context
                    <select
                      {...validation}
                      aria-describedby={
                        [
                          validation["aria-describedby"],
                          imageOutput && "skills-image-hint",
                        ]
                          .filter(Boolean)
                          .join(" ") || undefined
                      }
                      value={skills.context}
                      onChange={(event) =>
                        onChange({
                          ...skills,
                          context: event.target
                            .value as SkillSettings["context"],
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
              {imageOutput && (
                <p id="skills-image-hint" className="hint">
                  Image outputs do not support loading skills on demand.
                </p>
              )}
            </div>
            <ValidationScope path={["repositories"]}>
              {skills.repositories.map((repository, index) => {
                const savedBranch = showBranchSuggestion && repository.branch;
                return (
                  <ValidationScope key={index} path={[index]}>
                    <fieldset className="skills-repository">
                      <legend>Skill repository {index + 1}</legend>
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
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => removeRepository(index)}
                      >
                        Remove skill repository
                      </button>
                    </fieldset>
                  </ValidationScope>
                );
              })}
              <ValidationFeedback />
            </ValidationScope>
          </>
        )}
        <button
          type="button"
          ref={addButton}
          disabled={repositoryCount >= maxSkillRepositories}
          onClick={addRepository}
        >
          <Plus size={16} aria-hidden="true" />
          Add skill repository
        </button>
        <ValidationFeedback />
      </ValidationScope>
    </section>
  );
}
