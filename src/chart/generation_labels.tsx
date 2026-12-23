import {GenerationLabelPosition} from './generation_lines';

/**
 * The names of the generations, on the left of the chart area. They stay
 * there while the chart is dragged sideways, and follow its rows up and down.
 */
export function GenerationLabels(props: {labels: GenerationLabelPosition[]}) {
  if (!props.labels.length) {
    return null;
  }
  return (
    <div className="generation-labels" aria-hidden="true">
      {props.labels.map((label, i) => (
        <div
          key={i}
          className="generation-label"
          style={{top: label.y, color: label.color, borderColor: label.color}}
        >
          {label.text}
        </div>
      ))}
    </div>
  );
}
