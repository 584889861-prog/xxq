
import { Segmented as AntdSegmented } from 'antd';

export function Segmented({
  value,
  options,
  labels,
  onChange
}: {
  value: string;
  options: string[];
  labels?: Record<string, string>;
  onChange: (value: string) => void;
}) {
  const segmentedOptions = options.map((option) => ({
    label: labels?.[option] ?? option,
    value: option,
  }));

  return (
    <AntdSegmented
      className="appSegmented"
      value={value}
      options={segmentedOptions}
      onChange={(nextValue) => onChange(String(nextValue))}
    />
  );
}
