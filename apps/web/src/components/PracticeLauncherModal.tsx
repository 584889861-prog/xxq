import { useEffect, useState } from 'react';
import { Form, InputNumber, Modal, Switch } from 'antd';
import type { PracticeMode, PracticeRunMode } from '../types';

export interface PracticeLaunchConfig {
  key: string;
  title: string;
  description: string;
  mode: PracticeMode;
  defaultLimit: number;
  maxLimit: number;
  defaultSkipMastered: boolean;
  allowSkipMastered: boolean;
  runMode?: PracticeRunMode;
  extra?: Record<string, unknown>;
}

export interface PracticeLaunchValues {
  limit: number;
  skipMastered: boolean;
}

interface PracticeLaunchFormValues {
  limit: number;
  skipMastered: boolean;
}

export function PracticeLauncherModal({
  config,
  onCancel,
  onStart,
}: {
  config: PracticeLaunchConfig | null;
  onCancel: () => void;
  onStart: (config: PracticeLaunchConfig, values: PracticeLaunchValues) => Promise<void>;
}) {
  const [form] = Form.useForm<PracticeLaunchFormValues>();
  const [isLaunching, setIsLaunching] = useState(false);

  useEffect(() => {
    if (!config) {
      return;
    }
    form.setFieldsValue({
      limit: config.defaultLimit,
      skipMastered: config.defaultSkipMastered,
    });
  }, [config, form]);

  async function handleStart(values: PracticeLaunchFormValues) {
    if (!config) {
      return;
    }
    setIsLaunching(true);
    try {
      await onStart(config, values);
    } finally {
      setIsLaunching(false);
    }
  }

  return (
    <Modal
      title={config?.title ?? '启动练习'}
      open={Boolean(config)}
      okText="开始练习"
      cancelText="取消"
      confirmLoading={isLaunching}
      onCancel={onCancel}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      <p className="launcherDescription">{config?.description}</p>
      <Form<PracticeLaunchFormValues>
        className="launcherForm"
        form={form}
        layout="vertical"
        component="div"
        onFinish={(values) => void handleStart(values)}
      >
        <Form.Item
          name="limit"
          label="本次题量"
          rules={[{ required: true, message: '请输入本次题量' }]}
        >
          <InputNumber
            min={1}
            max={config?.maxLimit ?? 910}
            precision={0}
          />
        </Form.Item>
        <Form.Item
          name="skipMastered"
          label="跳过已掌握"
          valuePropName="checked"
        >
          <Switch disabled={!config?.allowSkipMastered} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
