
import { useEffect, useState } from 'react';
import {
  AimOutlined,
  CalendarOutlined,
  CloseCircleOutlined,
  FlagOutlined,
  ReloadOutlined,
  RobotOutlined,
  StarOutlined,
} from '@ant-design/icons';
import { Button as AntdButton, DatePicker, Form, InputNumber, List, Spin, Tag, TimePicker, Tooltip } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { apiRequest, apiStreamText, type StudyPlan, type TodayStudyTask } from '../api/client';
import {
  DATE_FORMAT,
  DEFAULT_AI_PLAN_DAILY_HOURS,
  DEFAULT_AI_PLAN_REMAINING_DAYS,
  DEFAULT_AI_PLAN_TOTAL_QUESTIONS,
  DEFAULT_STUDY_PLAN_EXAM_DATE,
  TIME_FORMAT,
  TIME_PICKER_BASE_DATE,
} from '../appConstants';
import { STUDY_PLAN_CONSTANTS } from '../constants';
import { AiResult } from '../components/AiResult';
import { MetricGrid, type MetricGridItem } from '../components/MetricGrid';
import { PageHeader } from '../components/PageHeader';
import { useAppFeedback } from '../hooks/useAppFeedback';
import { MotionList } from '../motion';
import type { PracticeMode, PracticeRunMode } from '../types';

interface StudyPlanFormValues {
  examDate: Dayjs;
  dailyGoal: number;
  targetScore: number;
  reminderTime: Dayjs;
}

interface AiStudyPlanFormValues {
  remainingDays: number;
  dailyHours: number;
  totalQuestions: number;
  targetScore: number;
}

export function StudyPlanPanel({
  onStartPractice,
  onError
}: {
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
  onError: (message: string) => void;
}) {
  const { message, notification } = useAppFeedback();
  const [planForm] = Form.useForm<StudyPlanFormValues>();
  const [aiPlanForm] = Form.useForm<AiStudyPlanFormValues>();
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [task, setTask] = useState<TodayStudyTask | null>(null);
  const [examDate, setExamDate] = useState(DEFAULT_STUDY_PLAN_EXAM_DATE);
  const [dailyGoal, setDailyGoal] = useState<number>(STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_GOAL);
  const [targetScore, setTargetScore] = useState<number>(STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE);
  const [reminderTime, setReminderTime] = useState<string>(STUDY_PLAN_CONSTANTS.DEFAULT_REMINDER_TIME);
  const [aiRemainingDays, setAiRemainingDays] = useState(DEFAULT_AI_PLAN_REMAINING_DAYS);
  const [aiDailyHours, setAiDailyHours] = useState(DEFAULT_AI_PLAN_DAILY_HOURS);
  const [aiTotalQuestions, setAiTotalQuestions] = useState(DEFAULT_AI_PLAN_TOTAL_QUESTIONS);
  const [aiTargetScore, setAiTargetScore] = useState<number>(STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE);
  const [aiPlanContent, setAiPlanContent] = useState('');
  const [isAiPlanLoading, setIsAiPlanLoading] = useState(false);
  const studyPlanMetrics: MetricGridItem[] = [
    { key: 'dailyQuestionGoal', label: '每日目标', value: task?.dailyQuestionGoal ?? dailyGoal },
    { key: 'remainingDays', label: '距离考试', value: `${task?.remainingDays ?? 0}天` },
    { key: 'todayDueCount', label: '今日待复习', value: task?.todayDueCount ?? 0 },
    { key: 'unattemptedCount', label: '未做题', value: task?.unattemptedCount ?? 0 },
  ];

  async function loadPlan() {
    const [planResponse, taskResponse] = await Promise.all([
      apiRequest<{ plan: StudyPlan | null }>('/api/study-plan'),
      apiRequest<{ task: TodayStudyTask }>('/api/study-plan/today'),
    ]);
    const nextRemainingDays = taskResponse.task.remainingDays || DEFAULT_AI_PLAN_REMAINING_DAYS;
    const nextTotalQuestions = taskResponse.task.unattemptedCount || DEFAULT_AI_PLAN_TOTAL_QUESTIONS;
    setPlan(planResponse.plan);
    setTask(taskResponse.task);
    setAiRemainingDays(nextRemainingDays);
    setAiTotalQuestions(nextTotalQuestions);
    aiPlanForm.setFieldsValue({
      remainingDays: nextRemainingDays,
      dailyHours: aiDailyHours,
      totalQuestions: nextTotalQuestions,
      targetScore: aiTargetScore,
    });
    if (planResponse.plan) {
      setExamDate(planResponse.plan.examDate);
      setDailyGoal(planResponse.plan.dailyGoal);
      setTargetScore(planResponse.plan.targetScore);
      setAiTargetScore(planResponse.plan.targetScore);
      setReminderTime(planResponse.plan.reminderTime ?? STUDY_PLAN_CONSTANTS.DEFAULT_REMINDER_TIME);
      planForm.setFieldsValue({
        examDate: dayjs(planResponse.plan.examDate),
        dailyGoal: planResponse.plan.dailyGoal,
        targetScore: planResponse.plan.targetScore,
        reminderTime: parseReminderTime(planResponse.plan.reminderTime ?? STUDY_PLAN_CONSTANTS.DEFAULT_REMINDER_TIME),
      });
      aiPlanForm.setFieldValue('targetScore', planResponse.plan.targetScore);
    }
  }

  async function savePlan(values: StudyPlanFormValues) {
    const nextExamDate = values.examDate.format(DATE_FORMAT);
    const nextReminderTime = values.reminderTime.format(TIME_FORMAT);
    try {
      const response = await apiRequest<{ plan: StudyPlan }>('/api/study-plan', {
        method: 'PUT',
        body: JSON.stringify({
          examDate: nextExamDate,
          dailyGoal: values.dailyGoal,
          targetScore: values.targetScore,
          reminderTime: nextReminderTime,
        }),
      });
      setPlan(response.plan);
      await loadPlan();
      message.success('学习计划已保存');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '保存计划失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  async function generateAiStudyPlan(values: AiStudyPlanFormValues) {
    setIsAiPlanLoading(true);
    setAiPlanContent('');
    try {
      const content = await apiStreamText('/api/ai/study-plan/stream', {
        method: 'POST',
        body: JSON.stringify({
          remainingDays: values.remainingDays,
          dailyHours: values.dailyHours,
          totalQuestions: values.totalQuestions,
          targetScore: values.targetScore,
        }),
      }, setAiPlanContent);
      setAiPlanContent(content);
      notification.success({
        message: 'AI 复习计划已生成',
        description: '可在学习计划页查看生成内容。',
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '生成计划失败';
      setAiPlanContent(errorMessage);
      notification.error({ message: 'AI 复习计划生成失败', description: errorMessage });
      onError(errorMessage);
    } finally {
      setIsAiPlanLoading(false);
    }
  }

  function syncStudyPlanFormValues(values: Partial<StudyPlanFormValues>) {
    if (values.examDate) {
      setExamDate(values.examDate.format(DATE_FORMAT));
    }
    if (typeof values.dailyGoal === 'number') {
      setDailyGoal(values.dailyGoal);
    }
    if (typeof values.targetScore === 'number') {
      setTargetScore(values.targetScore);
    }
    if (values.reminderTime) {
      setReminderTime(values.reminderTime.format(TIME_FORMAT));
    }
  }

  function syncAiPlanFormValues(values: Partial<AiStudyPlanFormValues>) {
    if (typeof values.remainingDays === 'number') {
      setAiRemainingDays(values.remainingDays);
    }
    if (typeof values.dailyHours === 'number') {
      setAiDailyHours(values.dailyHours);
    }
    if (typeof values.totalQuestions === 'number') {
      setAiTotalQuestions(values.totalQuestions);
    }
    if (typeof values.targetScore === 'number') {
      setAiTargetScore(values.targetScore);
    }
  }

  useEffect(() => {
    void loadPlan();
  }, []);

  return (
    <section>
      <Spin fullscreen spinning={isAiPlanLoading} tip="AI 复习计划生成中" />
      <PageHeader title="学习计划" subtitle={task?.summary} />
      <MetricGrid items={studyPlanMetrics} />
      <Form<StudyPlanFormValues>
        className="planEditor"
        form={planForm}
        layout="vertical"
        component="div"
        initialValues={{
          examDate: dayjs(DEFAULT_STUDY_PLAN_EXAM_DATE),
          dailyGoal,
          targetScore,
          reminderTime: parseReminderTime(reminderTime),
        }}
        onValuesChange={(_, values: Partial<StudyPlanFormValues>) => syncStudyPlanFormValues(values)}
        onFinish={(values) => void savePlan(values)}
      >
        <Form.Item
          name="examDate"
          label="考试日期"
          rules={[{ required: true, message: '请选择考试日期' }]}
        >
          <DatePicker
            allowClear={false}
            format={DATE_FORMAT}
          />
        </Form.Item>
        <Form.Item
          name="dailyGoal"
          label="每日刷题目标"
          rules={[{ required: true, message: '请输入每日刷题目标' }]}
        >
          <InputNumber
            min={1}
            max={STUDY_PLAN_CONSTANTS.MAX_DAILY_GOAL}
          />
        </Form.Item>
        <Form.Item
          name="targetScore"
          label="目标分"
          rules={[{ required: true, message: '请输入目标分' }]}
        >
          <InputNumber
            min={1}
            max={STUDY_PLAN_CONSTANTS.MAX_TARGET_SCORE}
          />
        </Form.Item>
        <Form.Item
          name="reminderTime"
          label="提醒时间"
          rules={[{ required: true, message: '请选择提醒时间' }]}
        >
          <TimePicker
            allowClear={false}
            format={TIME_FORMAT}
          />
        </Form.Item>
        <Form.Item>
          <AntdButton type="primary" htmlType="submit" icon={<CalendarOutlined />}>保存计划</AntdButton>
        </Form.Item>
      </Form>
      <div className="aiPlanPanel">
        <div className="editorSectionTitle">
          <span><RobotOutlined /> AI 复习计划</span>
          <Tooltip title="生成复习计划">
            <AntdButton type="text" icon={<RobotOutlined />} onClick={() => aiPlanForm.submit()} disabled={isAiPlanLoading} aria-label="生成复习计划" />
          </Tooltip>
        </div>
      <Form<AiStudyPlanFormValues>
          className="aiPlanForm"
          form={aiPlanForm}
          layout="vertical"
          component="div"
          initialValues={{
            remainingDays: aiRemainingDays,
            dailyHours: aiDailyHours,
            totalQuestions: aiTotalQuestions,
            targetScore: aiTargetScore,
          }}
          onValuesChange={(_, values: Partial<AiStudyPlanFormValues>) => syncAiPlanFormValues(values)}
          onFinish={(values) => void generateAiStudyPlan(values)}
        >
          <Form.Item
            name="remainingDays"
            label="剩余天数"
            rules={[{ required: true, message: '请输入剩余天数' }]}
          >
            <InputNumber
              min={1}
            />
          </Form.Item>
          <Form.Item
            name="dailyHours"
            label="每天小时"
            rules={[{ required: true, message: '请输入每天学习小时数' }]}
          >
            <InputNumber
              min={0.5}
              step={0.5}
            />
          </Form.Item>
          <Form.Item
            name="totalQuestions"
            label="题库题数"
            rules={[{ required: true, message: '请输入题库题数' }]}
          >
            <InputNumber
              min={1}
            />
          </Form.Item>
          <Form.Item
            name="targetScore"
            label="目标分"
            rules={[{ required: true, message: '请输入目标分' }]}
          >
            <InputNumber
              min={1}
              max={STUDY_PLAN_CONSTANTS.MAX_TARGET_SCORE}
            />
          </Form.Item>
          <Form.Item>
            <AntdButton type="primary" htmlType="submit" icon={<RobotOutlined />} disabled={isAiPlanLoading}>生成计划</AntdButton>
          </Form.Item>
        </Form>
        <AiResult content={aiPlanContent} isLoading={isAiPlanLoading} />
      </div>
      <MotionList className="actionBand" type="alpha">
        <AntdButton key="today-task" type="primary" icon={<AimOutlined />} onClick={() => onStartPractice('unattempted', '每日未做题任务', { limit: dailyGoal })}>今日任务</AntdButton>
        <AntdButton key="review-due" type="primary" icon={<CalendarOutlined />} onClick={() => onStartPractice('reviewDue', '今日待复习')}>待复习题</AntdButton>
        <AntdButton key="repeat" type="primary" icon={<ReloadOutlined />} onClick={() => onStartPractice('repeat', '反复练习')}>反复练习</AntdButton>
        <AntdButton key="high-frequency-wrong" type="primary" icon={<CloseCircleOutlined />} onClick={() => onStartPractice('highFrequencyWrong', '高频错题练习')}>高频错题</AntdButton>
        <AntdButton key="high-frequency" type="primary" icon={<FlagOutlined />} onClick={() => onStartPractice('highFrequency', '考前冲刺高频题')}>冲刺计划</AntdButton>
        <AntdButton key="cram-pack" type="primary" icon={<StarOutlined />} onClick={() => onStartPractice('cramPack', '考前必背题包', { skipMastered: true })}>必背题包</AntdButton>
      </MotionList>
      <List
        className="weakList phaseList"
        dataSource={task?.phases ?? []}
        locale={{ emptyText: '暂无阶段安排' }}
        renderItem={(phase, phaseIndex) => (
          <List.Item className="weakItem phaseItem">
            <List.Item.Meta title={phase} />
            <Tag color="processing">阶段 {phaseIndex + 1}</Tag>
          </List.Item>
        )}
      />
    </section>
  );
}

function parseReminderTime(reminderTime: string) {
  return dayjs(`${TIME_PICKER_BASE_DATE}T${reminderTime}:00`);
}
