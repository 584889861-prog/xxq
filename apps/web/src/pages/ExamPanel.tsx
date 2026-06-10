
import { useEffect, useState } from 'react';
import { ClockCircleOutlined, LeftOutlined, ProfileOutlined, RightOutlined } from '@ant-design/icons';
import { Button as AntdButton, Descriptions, Modal, Progress, Result, Steps } from 'antd';
import { apiRequest, type ExamReport } from '../api/client';
import { EmptyPanel } from '../components/EmptyPanel';
import { PageHeader } from '../components/PageHeader';
import { QuestionViewer } from '../components/QuestionViewer';
import { useAppFeedback } from '../hooks/useAppFeedback';
import type { ExamState } from '../types';
import { formatDuration } from '../utils/questionHelpers';

const EXAM_STEP_REVIEW_INDEX = 1;
const EXAM_STEP_REPORT_INDEX = 2;

export function ExamPanel({
  examState,
  onExamChange,
  onRefresh,
  onError
}: {
  examState: ExamState;
  onExamChange: (state: ExamState) => void;
  onRefresh: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const { message } = useAppFeedback();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answerMap, setAnswerMap] = useState<Record<number, string[]>>({});
  const [remainingSeconds, setRemainingSeconds] = useState(examState.exam.durationMinutes * 60);
  const [isSubmitConfirmOpen, setIsSubmitConfirmOpen] = useState(false);
  const [isExamSubmitting, setIsExamSubmitting] = useState(false);
  const currentQuestion = examState.questions[currentIndex];

  useEffect(() => {
    if (examState.report) {
      return;
    }
    const timerId = window.setInterval(() => {
      setRemainingSeconds((current) => Math.max(0, current - 1));
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [examState.report]);

  useEffect(() => {
    if (remainingSeconds === 0 && !examState.report) {
      void submitExam();
    }
  }, [remainingSeconds, examState.report]);

  async function submitExam() {
    if (isExamSubmitting) {
      return;
    }
    setIsExamSubmitting(true);
    try {
      const response = await apiRequest<{ report: ExamReport }>(`/api/exams/${examState.exam.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          answers: examState.questions.map((question) => ({
            questionId: question.id,
            answers: answerMap[question.id] ?? [],
            elapsedSeconds: 0,
          })),
        }),
      });
      onExamChange({ ...examState, report: response.report });
      await onRefresh();
      setIsSubmitConfirmOpen(false);
      message.success('交卷成功，考试报告已生成');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '交卷失败';
      message.error(errorMessage);
      onError(errorMessage);
    } finally {
      setIsExamSubmitting(false);
    }
  }

  if (examState.report) {
    return (
      <section>
        <PageHeader title="考试报告" subtitle={`得分 ${examState.report.score}`} />
        <div className="examReportPanel">
          <Steps
            className="examSteps"
            current={EXAM_STEP_REPORT_INDEX}
            items={[
              { title: '答题' },
              { title: '检查' },
              { title: '交卷' },
            ]}
          />
          <Result
            status="success"
            title={`得分 ${examState.report.score}`}
            subTitle={`用时 ${formatDuration(examState.report.elapsedSeconds)}`}
          />
          <Descriptions
            bordered
            column={{ xs: 1, sm: 2, md: 4 }}
            items={[
              { key: 'totalQuestions', label: '总题数', children: examState.report.totalQuestions },
              { key: 'correctCount', label: '答对', children: examState.report.correctCount },
              { key: 'score', label: '正确率', children: `${examState.report.score}%` },
              { key: 'wrongCount', label: '错题', children: examState.report.wrongQuestionIds.length },
            ]}
          />
        </div>
      </section>
    );
  }

  if (!currentQuestion) {
    return <EmptyPanel title="模拟考试" text="暂无试题" />;
  }

  const answeredQuestionCount = examState.questions.filter((question) => (answerMap[question.id] ?? []).length > 0).length;
  const unansweredQuestionCount = examState.questions.length - answeredQuestionCount;
  const examStepIndex = answeredQuestionCount === examState.questions.length ? EXAM_STEP_REVIEW_INDEX : 0;

  return (
    <section>
      <PageHeader
        title="模拟考试"
        subtitle={`${currentIndex + 1}/${examState.questions.length}`}
        action={<span className="timer"><ClockCircleOutlined /> {formatDuration(remainingSeconds)}</span>}
      />
      <Steps
        className="examSteps"
        current={examStepIndex}
        items={[
          { title: '答题', description: `已答 ${answeredQuestionCount}/${examState.questions.length}` },
          { title: '检查', description: '确认未答题' },
          { title: '交卷', description: '生成报告' },
        ]}
      />
      <div className="examWorkspace">
        <div className="examQuestionColumn">
          <QuestionViewer
            question={currentQuestion}
            selectedAnswers={answerMap[currentQuestion.id] ?? []}
            answered={false}
            onSelectedAnswersChange={(answers) => setAnswerMap((current) => ({ ...current, [currentQuestion.id]: answers }))}
          />
          <div className="pager">
            <AntdButton disabled={currentIndex === 0} icon={<LeftOutlined />} onClick={() => setCurrentIndex((value) => Math.max(0, value - 1))}>
              上一题
            </AntdButton>
            <AntdButton disabled={currentIndex >= examState.questions.length - 1} onClick={() => setCurrentIndex((value) => Math.min(examState.questions.length - 1, value + 1))}>
              下一题 <RightOutlined />
            </AntdButton>
            <AntdButton className="examSubmitButton" danger type="primary" icon={<ProfileOutlined />} onClick={() => setIsSubmitConfirmOpen(true)}>
              交卷
            </AntdButton>
          </div>
        </div>
        <div className="examNavigatorPanel">
          <div className="examNavigatorSummary">
            <span>答题进度</span>
            <strong>{answeredQuestionCount}/{examState.questions.length}</strong>
            <Progress percent={Math.round((answeredQuestionCount / examState.questions.length) * 100)} showInfo={false} strokeColor="#16736f" />
          </div>
          <div className="examAnswerSheet" aria-label="考试答题卡">
            {examState.questions.map((question, questionIndex) => (
              <AntdButton
                key={question.id}
                className={getExamAnswerSheetButtonClassName(questionIndex, currentIndex, answerMap[question.id])}
                onClick={() => setCurrentIndex(questionIndex)}
              >
                {questionIndex + 1}
              </AntdButton>
            ))}
          </div>
        </div>
      </div>
      <Modal
        title="确认交卷"
        open={isSubmitConfirmOpen}
        okText="确认交卷"
        cancelText="继续答题"
        okButtonProps={{ danger: true, loading: isExamSubmitting }}
        onCancel={() => setIsSubmitConfirmOpen(false)}
        onOk={() => void submitExam()}
      >
        <p>当前已答 {answeredQuestionCount}/{examState.questions.length}，仍有 {unansweredQuestionCount} 题未答。</p>
        <p>交卷后会立即生成考试报告，答案无法继续修改。</p>
      </Modal>
    </section>
  );
}

function getExamAnswerSheetButtonClassName(questionIndex: number, currentIndex: number, answers: string[] | undefined) {
  const classNames = ['examAnswerSheetButton'];
  if (questionIndex === currentIndex) {
    classNames.push('current');
  }
  if ((answers ?? []).length > 0) {
    classNames.push('answered');
  }
  return classNames.join(' ');
}
