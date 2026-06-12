
import { useEffect, useState } from 'react';
import { ClockCircleOutlined, FileSearchOutlined, LeftOutlined, ProfileOutlined, RightOutlined } from '@ant-design/icons';
import { Button as AntdButton, Collapse, Descriptions, Modal, Progress, Result, Spin, Steps, Tag } from 'antd';
import { apiRequest, type ExamReport, type StudyQuestion } from '../api/client';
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
  onStartNewExam,
  onStartWrongReview,
  onError
}: {
  examState: ExamState;
  onExamChange: (state: ExamState) => void;
  onRefresh: () => Promise<void>;
  onStartNewExam: () => Promise<void>;
  onStartWrongReview: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const { message } = useAppFeedback();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answerMap, setAnswerMap] = useState<Record<number, string[]>>({});
  const [remainingSeconds, setRemainingSeconds] = useState(examState.exam.durationMinutes * 60);
  const [questionElapsedSecondsMap, setQuestionElapsedSecondsMap] = useState<Record<number, number>>({});
  const [wrongQuestionMap, setWrongQuestionMap] = useState<Record<number, StudyQuestion>>({});
  const [isWrongReviewLoading, setIsWrongReviewLoading] = useState(false);
  const [isSubmitConfirmOpen, setIsSubmitConfirmOpen] = useState(false);
  const [isExamSubmitting, setIsExamSubmitting] = useState(false);
  const currentQuestion = examState.questions[currentIndex];
  const reportWrongQuestionKey = examState.report ? examState.report.wrongQuestionIds.join(',') : '';

  useEffect(() => {
    setCurrentIndex(0);
    setAnswerMap({});
    setRemainingSeconds(examState.exam.durationMinutes * 60);
    setQuestionElapsedSecondsMap({});
    setWrongQuestionMap({});
    setIsSubmitConfirmOpen(false);
    setIsExamSubmitting(false);
  }, [examState.exam.durationMinutes, examState.exam.id]);

  useEffect(() => {
    if (examState.report || !currentQuestion || remainingSeconds <= 0) {
      return;
    }
    const timerId = window.setInterval(() => {
      setRemainingSeconds((current) => Math.max(0, current - 1));
      setQuestionElapsedSecondsMap((current) => ({
        ...current,
        [currentQuestion.id]: (current[currentQuestion.id] ?? 0) + 1,
      }));
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [currentQuestion, examState.report, remainingSeconds]);

  useEffect(() => {
    if (remainingSeconds === 0 && !examState.report) {
      void submitExam();
    }
  }, [remainingSeconds, examState.report]);

  useEffect(() => {
    const report = examState.report;
    if (!report || report.wrongQuestionIds.length === 0) {
      setWrongQuestionMap({});
      return;
    }

    let isCancelled = false;
    setIsWrongReviewLoading(true);
    Promise.all(
      report.wrongQuestionIds.map((questionId) => (
        apiRequest<{ question: StudyQuestion }>(`/api/questions/${questionId}`).then((response) => response.question)
      ))
    )
      .then((questions) => {
        if (isCancelled) {
          return;
        }
        setWrongQuestionMap(Object.fromEntries(questions.map((question) => [question.id, question])));
      })
      .catch((error: unknown) => {
        if (isCancelled) {
          return;
        }
        const errorMessage = error instanceof Error ? error.message : '错题回顾加载失败';
        message.error(errorMessage);
        onError(errorMessage);
      })
      .finally(() => {
        if (!isCancelled) {
          setIsWrongReviewLoading(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [examState.report?.examId, message, onError, reportWrongQuestionKey]);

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
            elapsedSeconds: questionElapsedSecondsMap[question.id] ?? 0,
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

  async function startNewExam() {
    try {
      await onStartNewExam();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '创建考试失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  async function startWrongReview() {
    try {
      await onStartWrongReview();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '创建错题练习失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  if (examState.report) {
    const report = examState.report;
    return (
      <section>
        <PageHeader title="考试报告" subtitle={`第 ${report.rank}/${report.totalAttempts} 次模拟 · 得分 ${report.score}`} />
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
            title={`得分 ${report.score}`}
            subTitle={`用时 ${formatDuration(report.elapsedSeconds)} · 历史排名第 ${report.rank}/${report.totalAttempts}`}
          />
          <Descriptions
            bordered
            column={{ xs: 1, sm: 2, md: 4 }}
            items={[
              { key: 'totalQuestions', label: '总题数', children: report.totalQuestions },
              { key: 'correctCount', label: '答对', children: report.correctCount },
              { key: 'score', label: '正确率', children: `${report.score}%` },
              { key: 'elapsedSeconds', label: '实际用时', children: formatDuration(report.elapsedSeconds) },
              { key: 'wrongCount', label: '错题', children: report.wrongQuestionIds.length },
              { key: 'rank', label: '历史排名', children: `第 ${report.rank}/${report.totalAttempts}` },
              { key: 'percentile', label: '历史领先', children: `${report.percentile}%` },
            ]}
          />
          <div className="examReportActions">
            <AntdButton type="primary" icon={<ProfileOutlined />} onClick={() => void startNewExam()}>
              再考一次
            </AntdButton>
            <AntdButton icon={<FileSearchOutlined />} disabled={report.wrongQuestionIds.length === 0} onClick={() => void startWrongReview()}>
              重做错题
            </AntdButton>
          </div>
          {report.wrongQuestionIds.length > 0 && (
            <div className="examWrongReviewPanel">
              <div className="examWrongReviewHeader">
                <strong>本次错题回顾</strong>
                <span>{report.wrongQuestionIds.length} 道题已进入错题本</span>
              </div>
              {isWrongReviewLoading ? (
                <div className="examWrongReviewLoading"><Spin tip="加载错题" /></div>
              ) : (
                <Collapse
                  className="examWrongReviewList"
                  items={report.wrongQuestionIds.map((questionId, questionIndex) => {
                    const wrongQuestion = wrongQuestionMap[questionId];
                    return {
                      key: String(questionId),
                      label: wrongQuestion ? (
                        <span className="examWrongReviewLabel">
                          <strong>#{wrongQuestion.questionNumber}</strong>
                          <Tag>{wrongQuestion.type}</Tag>
                          <span>{wrongQuestion.knowledgePoint}</span>
                        </span>
                      ) : `错题 ${questionIndex + 1}`,
                      children: wrongQuestion ? (
                        <QuestionViewer
                          question={wrongQuestion}
                          selectedAnswers={answerMap[wrongQuestion.id] ?? []}
                          answered
                          revealAnswer
                          revealExplanation
                          showAnswerPanel
                          answerPanelDefaultActiveKeys={['answer', 'explanation']}
                          onSelectedAnswersChange={() => undefined}
                        />
                      ) : (
                        <div className="examWrongReviewMissing">错题详情暂不可用</div>
                      ),
                    };
                  })}
                />
              )}
            </div>
          )}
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
