import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import {
  isChatFormat,
  type CaseRecord,
  type GridDraftInput,
} from "../../server/domain";
import {
  axisParameters,
  parameterNames,
  type AxisSide,
  type CommonParameterId,
  type ParameterId,
} from "../../server/parameters";
import type { Model } from "../../server/provider";
import { CriteriaEditor } from "./criteria-editor";
import {
  addCaseAction,
  caseValueAction,
  variableRenameError,
  type InputAction,
  type ParameterSetter,
} from "./change-axis";
import { VariableInput, VariableTextInput } from "./variable-input";
import { CompleteInputEditor } from "./complete-input-editor";
import { ScalarControl } from "./scalar-control";
import { SkillsEditor } from "./skills-section";
import { tooltipRef } from "../components/use-tooltip";
import { ReorderHandle } from "./reorder-handle";
import {
  ValidationFeedback,
  ValidationField,
  ValidationScope,
} from "./validation-feedback";
import { EditableTitle } from "../components/editable-title";
import { variableName } from "../../server/prompt-variables";
import "./case-table.css";

type LayoutField =
  { parameter: CommonParameterId } | { parameter: "variable"; index: number };

type ModelFilters = Partial<Record<"model" | "judge_model", string>>;

function fieldsFor(input: GridDraftInput, side: AxisSide): LayoutField[] {
  const fields: LayoutField[] = [];
  for (const parameter of axisParameters(input, side)) {
    if (parameter === "variable") {
      for (const [index, field] of (input[side][0]?.variable ?? []).entries())
        if (field !== null) fields.push({ parameter, index });
    } else fields.push({ parameter });
  }
  return fields;
}

function fieldKey(field: LayoutField) {
  return field.parameter === "variable"
    ? `variable-${field.index}`
    : field.parameter;
}

function CaseHeaderRemove({
  label,
  tooltip,
  disabled = false,
  danger = true,
  onRemove,
}: {
  label: string;
  tooltip: string;
  disabled?: boolean;
  danger?: boolean;
  onRemove: () => void;
}) {
  return (
    <span
      className="case-header-controls"
      ref={tooltipRef}
      data-tooltip={tooltip}
      tabIndex={disabled ? 0 : undefined}
    >
      <button
        type="button"
        className={`text-button editor-icon-button${danger ? " editor-icon-danger" : ""}`}
        aria-label={label}
        disabled={disabled}
        onClick={onRemove}
      >
        <X aria-hidden="true" />
      </button>
    </span>
  );
}

function CaseValue({
  input,
  entry,
  parameter,
  models,
  judgeModels,
  modelFilters,
  onModelFilterChange,
  onChange,
}: {
  input: GridDraftInput;
  entry: CaseRecord;
  parameter: Exclude<CommonParameterId, "input" | "judge_system" | "skills">;
  models: Model[];
  judgeModels: Model[];
  modelFilters?: ModelFilters;
  onModelFilterChange: (
    parameter: "model" | "judge_model",
    filter: string,
  ) => void;
  onChange: ParameterSetter;
}) {
  if (parameter === "judge_criteria")
    return (
      <CriteriaEditor
        criteria={entry.judge_criteria ?? []}
        onChange={(value) => onChange(parameter, value)}
      />
    );
  return (
    <ScalarControl
      parameter={parameter}
      value={
        entry[parameter] ??
        (parameter === "model" || parameter === "judge_model"
          ? ""
          : parameter === "effort" || parameter === "judge_effort"
            ? "default"
            : "auto")
      }
      format={input.format}
      models={parameter === "judge_model" ? judgeModels : models}
      initialFilter={
        parameter === "model" || parameter === "judge_model"
          ? modelFilters?.[parameter]
          : undefined
      }
      onFilterChange={
        parameter === "model" || parameter === "judge_model"
          ? (filter) => onModelFilterChange(parameter, filter)
          : undefined
      }
      onChange={(value) => onChange(parameter, value)}
    />
  );
}

export function GridLayoutTable({
  input,
  side,
  models,
  judgeModels,
  showBranchSuggestion,
  revisionVariables,
  onAction,
  onBusy,
  compatibility,
  children,
}: {
  input: GridDraftInput;
  side: AxisSide;
  models: Model[];
  judgeModels: Model[];
  showBranchSuggestion: boolean;
  revisionVariables: string;
  onAction: (action: InputAction) => void;
  onBusy: (busy: boolean) => void;
  compatibility: (
    side: AxisSide,
    parameter: ParameterId,
    caseIndex?: number,
    fieldIndex?: number,
    messageIndex?: number,
  ) => ReactNode;
  children?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const focusedCase = useRef<string | undefined>(undefined);
  const modelFilters = useRef(new Map<string, ModelFilters>());
  const [dragging, setDragging] = useState<number>();
  const [dragTarget, setDragTarget] = useState<number>();
  const fields = fieldsFor(input, side);
  const entries = input[side];
  const rowCases = side === "rows";
  const dualCases = input.caseAxes.length > 1;
  const axisName = rowCases ? "Row" : "Column";
  const chatInput =
    isChatFormat(input.format) &&
    fields.some((field) => field.parameter === "input");
  const columnWidths = rowCases
    ? fields.map((field) =>
        chatInput && field.parameter === "input" ? 420 : 300,
      )
    : entries.map(() => (chatInput ? 420 : 300));
  const requiredWidth = `calc(var(--case-label-width) + ${columnWidths.reduce((sum, width) => sum + width, 0)}px)`;
  function token(side: AxisSide, index: number) {
    return `$${variableName(input, side, index)}`;
  }
  function sideName(side: AxisSide) {
    return side === "rows" ? "row" : "column";
  }
  function caseHeader(side: AxisSide, index: number) {
    const entries = input[side];
    const name = sideName(side);
    return (
      <>
        <div
          className={`case-header-rail${side === "rows" ? " row-label" : ""}`}
        >
          <ReorderHandle
            index={index}
            label={`Move ${name} case ${index + 1}`}
            root={root}
            orientation={side === "rows" ? "vertical" : "horizontal"}
            itemSelector={
              side === "rows"
                ? ".layout-parameter-table > tbody > tr"
                : '.layout-parameter-table > thead > tr > th[scope="col"]'
            }
            count={entries.length}
            onMove={(from, to) =>
              onAction({ type: "move-case", side, index: from, to })
            }
            onDragChange={(source, target) => {
              setDragging(source);
              setDragTarget(target);
            }}
          />
          <EditableTitle
            value={entries[index].name ?? ""}
            placeholder={`Case ${index + 1}`}
            label={`${side === "rows" ? "Row" : "Column"} case ${index + 1} name`}
            editLabel={`Rename ${name} case ${index + 1}`}
            onSave={(name) =>
              onAction({ type: "rename-case", side, index, name })
            }
          />
          <CaseHeaderRemove
            label={`Remove ${name} case ${index + 1}`}
            tooltip={
              entries.length <= 1
                ? "Keep at least one case"
                : `Remove ${name} case ${index + 1} and its values`
            }
            disabled={entries.length <= 1}
            onRemove={() => onAction({ type: "remove-case", side, index })}
          />
        </div>
        <ValidationFeedback path={[side, index]} />
        <ValidationFeedback path={[side, index, "id"]} />
        <ValidationFeedback path={[side, index, "variable"]} />
      </>
    );
  }
  function dragAttributes(index: number) {
    return {
      "data-dragging": dragging === index,
      "data-insertion":
        dragTarget === index
          ? "before"
          : index === entries.length - 1 && dragTarget === entries.length
            ? "after"
            : undefined,
    };
  }
  function header(side: AxisSide, field: LayoutField) {
    const vertical = side === "columns";
    const label =
      field.parameter === "variable"
        ? token(side, field.index)
        : field.parameter === "input"
          ? isChatFormat(input.format)
            ? "Chat history"
            : "Prompt"
          : parameterNames[field.parameter];
    return (
      <>
        <div
          className={`layout-parameter-heading${vertical ? " row-label" : ""}`}
        >
          {field.parameter === "variable" ? (
            <EditableTitle
              value={input.variableNames?.[side]?.[field.index] ?? ""}
              icon={
                input.variableNames?.[side]?.[field.index] ? "$" : undefined
              }
              trim={false}
              placeholder={label}
              label={`${side === "rows" ? "Row" : "Column"} variable ${field.index + 1} name`}
              editLabel={`Rename ${sideName(side)} variable ${field.index + 1}`}
              onSave={(value) => {
                const name = value.replace(/[a-z]/g, (letter) =>
                  letter.toUpperCase(),
                );
                const error = variableRenameError(
                  input,
                  side,
                  field.index,
                  name,
                );
                if (error) throw new Error(error);
                onAction({
                  type: "rename-variable",
                  side,
                  index: field.index,
                  name,
                });
              }}
            />
          ) : (
            <span>{label}</span>
          )}
          {field.parameter === "variable" ? (
            <CaseHeaderRemove
              label={`Remove ${label}`}
              tooltip={`Remove ${label} and its values from all cases`}
              onRemove={() =>
                onAction({ type: "remove-variable", side, index: field.index })
              }
            />
          ) : (
            <CaseHeaderRemove
              label={`Make ${label.toLowerCase()} common${dualCases ? ` from ${sideName(side)} cases` : ""}`}
              tooltip={`Return ${label.toLowerCase()} from ${sideName(side)} cases to common parameters`}
              danger={false}
              onRemove={() =>
                onAction({ type: "to-common", parameter: field.parameter })
              }
            />
          )}
        </div>
      </>
    );
  }
  function editorValue(side: AxisSide, field: LayoutField, caseIndex: number) {
    const entry = input[side][caseIndex];
    if (field.parameter === "variable") {
      const index = field.index;
      return (
        <VariableInput
          label={`${token(side, index)}, case ${caseIndex + 1}`}
          field={entry.variable?.[index] ?? { text: "" }}
          onBusy={onBusy}
          onChange={(value) =>
            onAction(
              caseValueAction(
                side,
                caseIndex,
                "variable",
                (entry.variable ?? [{ text: "" }]).map(
                  (previous, fieldIndex) =>
                    fieldIndex === index ? value : previous,
                ),
              ),
            )
          }
        >
          {compatibility(side, "variable", caseIndex, index)}
        </VariableInput>
      );
    }
    const parameter = field.parameter;
    if (parameter === "input") {
      const messages = entry.input ?? [];
      const label = isChatFormat(input.format) ? "Chat history" : "Prompt";
      return (
        <div
          role="group"
          className={
            isChatFormat(input.format) ? undefined : "case-prompt-editor"
          }
          aria-label={`${side === "rows" ? "Row" : "Column"} case ${caseIndex + 1} ${label}`}
        >
          <CompleteInputEditor
            format={input.format}
            messages={messages}
            source={side}
            caseIndex={caseIndex}
            onAction={onAction}
            onBusy={onBusy}
            compatibility={(messageIndex) =>
              compatibility(side, "input", caseIndex, undefined, messageIndex)
            }
          />
        </div>
      );
    }
    if (parameter === "judge_system") {
      const label = `${side === "rows" ? "Row" : "Column"} case ${caseIndex + 1} ${parameterNames.judge_system}`;
      return (
        <div role="group" className="case-prompt-editor" aria-label={label}>
          <ValidationField>
            {(validation) => (
              <div className="variable-cell-input">
                <VariableTextInput
                  id={`case-${entry.id}-judge-system`}
                  label={label}
                  text={entry.judge_system!}
                  validation={validation}
                  onChange={(value) =>
                    onAction(caseValueAction(side, caseIndex, parameter, value))
                  }
                />
              </div>
            )}
          </ValidationField>
        </div>
      );
    }
    if (parameter === "skills") {
      return (
        <div
          role="group"
          aria-label={`${axisName} case ${caseIndex + 1} skills`}
        >
          <SkillsEditor
            skills={entry.skills}
            imageOutput={input.format === "image"}
            showBranchSuggestion={showBranchSuggestion}
            revisionVariables={revisionVariables}
            onChange={(value) =>
              onAction(caseValueAction(side, caseIndex, parameter, value))
            }
          />
        </div>
      );
    }
    return (
      <div
        role="group"
        aria-label={`${side === "rows" ? "Row" : "Column"} case ${caseIndex + 1} ${parameter === "judge_criteria" ? "judge criteria" : parameterNames[parameter]}`}
      >
        <CaseValue
          input={input}
          entry={entry}
          parameter={parameter}
          models={models}
          judgeModels={judgeModels}
          modelFilters={modelFilters.current.get(entry.id)}
          onModelFilterChange={(parameter, filter) => {
            const previous = modelFilters.current.get(entry.id);
            if (previous?.[parameter] === filter) return;
            modelFilters.current.set(entry.id, {
              ...previous,
              [parameter]: filter,
            });
          }}
          onChange={(parameter, value) =>
            onAction(caseValueAction(side, caseIndex, parameter, value))
          }
        />
        {compatibility(side, parameter, caseIndex)}
      </div>
    );
  }
  function cell(field: LayoutField, caseIndex: number) {
    const path: (string | number)[] = [side, caseIndex, field.parameter];
    if (field.parameter === "variable") path.push(field.index);
    return (
      <td
        key={rowCases ? fieldKey(field) : entries[caseIndex].id}
        className={
          field.parameter === "variable" ||
          field.parameter === "judge_system" ||
          (field.parameter === "input" && !isChatFormat(input.format))
            ? "case-prompt-cell"
            : undefined
        }
        data-case-id={rowCases ? undefined : entries[caseIndex].id}
        data-field={field.parameter}
        data-case-parameter={`${side}-${field.parameter}`}
        {...(rowCases ? {} : dragAttributes(caseIndex))}
      >
        <ValidationScope path={path}>
          {editorValue(side, field, caseIndex)}
        </ValidationScope>
      </td>
    );
  }
  function add(kind: "case" | "variable") {
    const previousFocus = document.activeElement;
    if (kind === "case") {
      const source =
        entries.find((entry) => entry.id === focusedCase.current) ??
        entries.at(-1);
      const action = addCaseAction(input, side, source);
      const filters = source && modelFilters.current.get(source.id);
      if (filters) modelFilters.current.set(action.value.id, { ...filters });
      onAction(action);
    } else onAction({ type: "add-variable", side });
    requestAnimationFrame(() => {
      if (
        document.activeElement !== document.body &&
        document.activeElement !== previousFocus
      )
        return;
      root.current
        ?.querySelector<HTMLButtonElement>(`[data-add="${kind}"]`)
        ?.focus();
    });
  }
  function addCase() {
    return (
      <button
        type="button"
        className="text-button case-axis-add"
        aria-label={dualCases ? `new ${sideName(side)} case` : "new case"}
        data-add="case"
        onClick={() => add("case")}
      >
        <Plus aria-hidden="true" />
        new case
      </button>
    );
  }
  function addVariable() {
    return (
      <button
        type="button"
        className="text-button case-axis-add"
        aria-label={
          dualCases ? `new ${sideName(side)} variable` : "new variable"
        }
        data-add="variable"
        disabled={!entries.length}
        onClick={() => add("variable")}
      >
        <Plus aria-hidden="true" />
        new variable
      </button>
    );
  }
  return (
    <div
      className="variable-editor"
      ref={root}
      style={{ "--case-required-width": requiredWidth } as CSSProperties}
      data-populated={entries.length > 0 && fields.length > 0}
      data-case-axis={side}
      onFocusCapture={(event) => {
        const id = (event.target as Element)
          .closest<HTMLElement>("[data-case-id]")
          ?.getAttribute("data-case-id");
        if (id && entries.some((entry) => entry.id === id))
          focusedCase.current = id;
      }}
    >
      <h3 className="case-table-heading">{axisName} cases</h3>
      {entries.length ? (
        <>
          <div
            className="variable-table-scroll"
            role="region"
            aria-label={
              dualCases
                ? `${axisName} cases; scroll for more cases and fields`
                : "Editable case parameters; scroll for more cases and fields"
            }
            tabIndex={0}
          >
            <div className="case-table-plane">
              <table
                className="variable-table layout-parameter-table"
                aria-label={
                  dualCases ? `${axisName} cases` : "Grid layout parameters"
                }
              >
                <colgroup>
                  <col style={{ width: "var(--case-label-width)" }} />
                  {columnWidths.map((width, index) => (
                    <col
                      key={index}
                      style={
                        rowCases && fields.length > 1 && width !== 300
                          ? { width }
                          : undefined
                      }
                    />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <td className="variable-corner" />
                    {rowCases
                      ? fields.map((field) => (
                          <th
                            scope="col"
                            key={fieldKey(field)}
                            data-field={field.parameter}
                          >
                            {header(side, field)}
                          </th>
                        ))
                      : entries.map((entry, index) => (
                          <th
                            scope="col"
                            key={entry.id}
                            data-case-id={entry.id}
                            {...dragAttributes(index)}
                          >
                            {caseHeader(side, index)}
                          </th>
                        ))}
                  </tr>
                </thead>
                <tbody>
                  {rowCases
                    ? entries.map((entry, index) => (
                        <tr
                          key={entry.id}
                          data-case-id={entry.id}
                          {...dragAttributes(index)}
                        >
                          <th scope="row">{caseHeader(side, index)}</th>
                          {fields.map((field) => cell(field, index))}
                        </tr>
                      ))
                    : fields.map((field) => (
                        <tr key={fieldKey(field)}>
                          <th scope="row">{header(side, field)}</th>
                          {entries.map((_, index) => cell(field, index))}
                        </tr>
                      ))}
                </tbody>
              </table>
              <div className="case-table-footer">
                <div className="case-table-actions">
                  {addCase()}
                  {addVariable()}
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="variable-table-actions">
          {addCase()}
          {addVariable()}
        </div>
      )}
      {children}
    </div>
  );
}
