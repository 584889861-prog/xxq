
import { useEffect, useMemo, useState } from 'react';
import { ClockCircleOutlined, FileSearchOutlined, LeftOutlined, ProfileOutlined, RightOutlined, UnorderedListOutlined } from '@ant-design/icons';
import { Button as AntdButton, Checkbox, Collapse, Descriptions, Drawer, InputNumber, Modal, Progress, Result, Spin, Steps, Tag } from 'antd';
import { apiRequest, type ExamReport, type PublicAppConfig, type StudyQuestion, type UserProfileSettings } from '../api/client';
import { EmptyPanel } from '../components/EmptyPanel';
import { PageHeader } from '../components/PageHeader';
import { QuestionViewer } from '../components/QuestionViewer';
import { useAppFeedback } from '../hooks/useAppFeedback';
import { useIsMobile } from '../responsive';
import { DEFAULT_EXAM_QUESTION_TYPE_POINTS, EXAM_CONSTANTS, EXAM_QUESTION_TYPE_POINT_LIMITS, QUESTION_TYPE_VALUES } from '../constants';
import type { ExamStartOptions, ExamState } from '../types';
import { createExamStartOptions, type NormalizedExamStartOptions } from '../utils/examSettings';
import { formatDuration } from '../utils/questionHelpers';

const EXAM_STEP_REVIEW_INDEX = 1;
const EXAM_STEP_REPORT_INDEX = 2;
const EXAM_SCOPE_ALL_LABEL = '全题库随机';
const EXAM_PASSING_SCORE = 60;

export function ExamStartPanel({
  profileSettings,
  publicConfig,
  onStartExam,
  onError,
}: {
  profileSettings: UserProfileSettings | null;
  publicConfig: PublicAppConfig | null;
  onStartExam: (options: NormalizedExamStartOptions) => Promise<void>;
  onError: (message: string) => void;
}) {
  const { message } = useAppFeedback();
  const examConfig = publicConfig?.exam;
  const availableQuestionTypes = useMemo(() => [...(examConfig?.questionTypes ?? QUESTION_TYPE_VALUES)], [examConfig?.questionTypes]);
  const defaultQuestionTypePoints = useMemo<Record<string, number>>(
    () => ({ ...DEFAULT_EXAM_QUESTION_TYPE_POINTS, ...(examConfig?.defaultQuestionTypePoints ?? {}) }),
    [examConfig?.defaultQuestionTypePoints],
  );
  const defaultQuestionCount = profileSettings?.defaultExamQuestionCount ?? examConfig?.defaultQuestionCount ?? EXAM_CONSTANTS.DEFAULT_QUESTION_COUNT;
  const minQuestionCount = examConfig?.minQuestionCount ?? EXAM_CONSTANTS.MIN_QUESTION_COUNT;
  const maxQuestionCount = examConfig?.maxQuestionCount ?? EXAM_CONSTANTS.MAX_QUESTION_COUNT;
  const defaultDurationMinutes = profileSettings?.defaultExamDurationMinutes ?? examConfig?.defaultDurationMinutes ?? EXAM_CONSTANTS.DEFAULT_DURATION_MINUTES;
  const maxDurationMinutes = examConfig?.maxDurationMinutes ?? EXAM_CONSTANTS.MAX_DURATION_MINUTES;
  const minQuestionTypePoint = examConfig?.minQuestionTypePoint ?? EXAM_QUESTION_TYPE_POINT_LIMITS.MIN;
  const maxQuestionTypePoint = examConfig?.maxQuestionTypePoint ?? EXAM_QUESTION_TYPE_POINT_LIMITS.MAX;
  const [questionCount, setQuestionCount] = useState(defaultQuestionCount);
  const [durationMinutes, setDurationMinutes] = useState(defaultDurationMinutes);
  const [selectedQuestionTypes, setSelectedQuestionTypes] = useState<string[]>(availableQuestionTypes);
  const [questionTypePoints, setQuestionTypePoints] = useState<Record<string, number>>(defaultQuestionTypePoints);
  const [isStarting, setIsStarting] = useState(false);
  const normalizedQuestionCount = clampExamNumber(questionCount, minQuestionCount, maxQuestionCount);
  const normalizedDurationMinutes = clampExamNumber(durationMinutes, 1, maxDurationMinutes);
  const questionTypeSummary = selectedQuestionTypes.length > 0 ? selectedQuestionTypes.join('、') : '未选择';
  const questionTypePointSummary = selectedQuestionTypes.length > 0
    ? selectedQuestionTypes
      .map((questionType) => `${questionType}${clampExamNumber(
        questionTypePoints[questionType] ?? defaultQuestionTypePoints[questionType] ?? minQuestionTypePoint,
        minQuestionTypePoint,
        maxQuestionTypePoint,
      )}分`)
      .join(' / ')
    : '未配置';

  useEffect(() => {
    setQuestionCount(defaultQuestionCount);
    setDurationMinutes(defaultDurationMinutes);
  }, [defaultDurationMinutes, defaultQuestionCount]);

  useEffect(() => {
    setSelectedQuestionTypes(availableQuestionTypes);
    setQuestionTypePoints(defaultQuestionTypePoints);
  }, [availableQuestionTypes, defaultQuestionTypePoints]);

  async function startConfiguredExam() {
    const normalizedOptions = createExamStartOptions({
      questionCount,
      durationMinutes,
      selectedQuestionTypes,
      questionTypePoints,
      defaultQuestionTypePoints,
      minQuestionCount,
      maxQuestionCount,
      maxDurationMinutes,
      minQuestionTypePoint,
      maxQuestionTypePoint,
    });
    if (!normalizedOptions) {
      message.warning('请至少选择一种题型');
      return;
    }

    setIsStarting(true);
    try {
      await onStartExam(normalizedOptions);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '创建考试失败';
      message.error(errorMessage);
      onError(errorMessage);
    } finally {
      setIsStarting(false);
    }
  }

  return (
    <section>
      <PageHeader title="模拟考试" subtitle="确认题量、时长和计分规则后再开始计时" />
      <div className="examStartPanel">
        <div className="examStartPreset">
          <div>
            <Tag color="processing">标准模拟</Tag>
            <strong>按当前题库生成一场完整模拟考试</strong>
            <span>默认使用全题库随机、当前题型范围和推荐计分；需要精细调整时再展开高级配置。</span>
          </div>
          <div className="examStartPresetStats" aria-label="本次模拟考试摘要">
            <span><b>{normalizedQuestionCount}</b><small>题</small></span>
            <span><b>{normalizedDurationMinutes}</b><small>分钟</small></span>
            <span><b>{EXAM_PASSING_SCORE}</b><small>及格参考</small></span>
          </div>
          <AntdButton type="primary" size="large" icon={<ProfileOutlined />} loading={isStarting} onClick={() => void startConfiguredExam()}>
            开始标准模考
          </AntdButton>
        </div>
        <div className="examStartConfig">
          <label>
            <span>考试范围</span>
            <strong className="examStartScopeValue">{EXAM_SCOPE_ALL_LABEL}</strong>
          </label>
          <label>
            <span>题量</span>
            <InputNumber
              min={minQuestionCount}
              max={maxQuestionCount}
              precision={0}
              value={questionCount}
              onChange={(value) => setQuestionCount(typeof value === 'number' ? value : defaultQuestionCount)}
            />
          </label>
          <label>
            <span>时长（分钟）</span>
            <InputNumber
              min={1}
              max={maxDurationMinutes}
              precision={0}
              value={durationMinutes}
              onChange={(value) => setDurationMinutes(typeof value === 'number' ? value : defaultDurationMinutes)}
            />
          </label>
        </div>
        <Collapse
          className="examStartAdvanced"
          size="small"
          items={[{
            key: 'rules',
            label: '高级题型与分值配置',
            children: (
              <div className="examStartRulePanel">
                <div className="examStartTypeGroup">
                  <span>题型配置</span>
                  <Checkbox.Group
                    options={availableQuestionTypes.map((questionType) => ({ label: questionType, value: questionType }))}
                    value={selectedQuestionTypes}
                    onChange={(checkedValues) => setSelectedQuestionTypes(checkedValues.map(String))}
                  />
                </div>
                <div className="examStartScorePanel">
                  <div>
                    <span>分值配置</span>
                    <small>只对已选题型生效，最终成绩按题型分值折算百分制</small>
                  </div>
                  <div className="examStartScoreGrid">
                    {availableQuestionTypes.map((questionType) => {
                      const isQuestionTypeSelected = selectedQuestionTypes.includes(questionType);
                      return (
                        <label className={!isQuestionTypeSelected ? 'disabled' : undefined} key={questionType}>
                          <span>{questionType}</span>
                          <InputNumber
                            min={minQuestionTypePoint}
                            max={maxQuestionTypePoint}
                            precision={0}
                            addonAfter="分"
                            disabled={!isQuestionTypeSelected}
                            value={questionTypePoints[questionType] ?? defaultQuestionTypePoints[questionType] ?? minQuestionTypePoint}
                            onChange={(value) => setQuestionTypePoints((current) => ({
                              ...current,
                              [questionType]: typeof value === 'number'
                                ? value
                                : defaultQuestionTypePoints[questionType] ?? minQuestionTypePoint,
                            }))}
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            ),
          }]}
        />
        <Descriptions
          className="examStartSummary"
          bordered
          column={{ xs: 1, sm: 2, md: 4 }}
          items={[
            { key: 'count', label: '本次题量', children: `${normalizedQuestionCount} 题` },
            { key: 'duration', label: '倒计时', children: `${normalizedDurationMinutes} 分钟` },
            { key: 'types', label: '题型范围', children: questionTypeSummary },
            { key: 'score', label: '分值规则', children: questionTypePointSummary },
            { key: 'history', label: '历史记录', children: '交卷后计入模拟考试历史' },
          ]}
        />
        <div className="examStartActions">
          <AntdButton type="primary" size="large" icon={<ProfileOutlined />} loading={isStarting} onClick={() => void startConfiguredExam()}>
            开始考试
          </AntdButton>
        </div>
      </div>
    </section>
  );
}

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
  onStartNewExam: (options?: ExamStartOptions) => Promise<void>;
  onStartWrongReview: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const { message } = useAppFeedback();
  const isMobile = useIsMobile();
  const [currentIndex, setCurrentIndex] = useState(examState.draft?.currentIndex ?? 0);
  const [answerMap, setAnswerMap] = useState<Record<number, string[]>>(examState.draft?.answerMap ?? {});
  const [remainingSeconds, setRemainingSeconds] = useState(examState.draft?.remainingSeconds ?? examState.exam.durationMinutes * 60);
  const [questionElapsedSecondsMap, setQuestionElapsedSecondsMap] = useState<Record<number, number>>(examState.draft?.questionElapsedSecondsMap ?? {});
  const [wrongQuestionMap, setWrongQuestionMap] = useState<Record<number, StudyQuestion>>({});
  const [isWrongReviewLoading, setIsWrongReviewLoading] = useState(false);
  const [isSubmitConfirmOpen, setIsSubmitConfirmOpen] = useState(false);
  const [isExamSubmitting, setIsExamSubmitting] = useState(false);
  const [isMobileAnswerSheetOpen, setIsMobileAnswerSheetOpen] = useState(false);
  const currentQuestion = examState.questions[currentIndex];
  const reportWrongQuestionKey = examState.report ? examState.report.wrongQuestionIds.join(',') : '';

  useEffect(() => {
    setCurrentIndex(examState.draft?.currentIndex ?? 0);
    setAnswerMap(examState.draft?.answerMap ?? {});
    setRemainingSeconds(examState.draft?.remainingSeconds ?? examState.exam.durationMinutes * 60);
    setQuestionElapsedSecondsMap(examState.draft?.questionElapsedSecondsMap ?? {});
    setWrongQuestionMap({});
    setIsSubmitConfirmOpen(false);
    setIsExamSubmitting(false);
    setIsMobileAnswerSheetOpen(false);
  }, [examState.exam.durationMinutes, examState.exam.id]);

  useEffect(() => {
    if (examState.report) {
      return;
    }
    onExamChange({
      ...examState,
      draft: {
        answerMap,
        currentIndex,
        questionElapsedSecondsMap,
        remainingSeconds,
      },
    });
  }, [answerMap, currentIndex, examState.exam.id, examState.report, questionElapsedSecondsMap, remainingSeconds]);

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
      onExamChange({ ...examState, report: response.report, draft: undefined });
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
                <div className="examWrongReviewLoading">
                  <Spin />
                  <span>加载错题</span>
                </div>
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
    return (
      <section>
        <PageHeader
          title="模拟考试"
          subtitle="当前考试暂无可用试题"
          action={(
            <AntdButton type="primary" icon={<ProfileOutlined />} onClick={() => void startNewExam()}>
              创建考试
            </AntdButton>
          )}
        />
        <EmptyPanel title="模拟考试" text="当前考试没有可用试题，请重新创建一场考试" />
      </section>
    );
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
      {isMobile && (
        <div className="mobileExamFocusBar">
          <div>
            <span>当前 {currentIndex + 1}/{examState.questions.length}</span>
            <strong>已答 {answeredQuestionCount} 道</strong>
            <Progress percent={Math.round((answeredQuestionCount / examState.questions.length) * 100)} showInfo={false} strokeColor="#16736f" />
          </div>
          <AntdButton icon={<UnorderedListOutlined />} onClick={() => setIsMobileAnswerSheetOpen(true)}>
            答题卡
          </AntdButton>
        </div>
      )}
      {!isMobile && (
        <Steps
          className="examSteps"
          current={examStepIndex}
          items={[
            { title: '答题', description: `已答 ${answeredQuestionCount}/${examState.questions.length}` },
            { title: '检查', description: '确认未答题' },
            { title: '交卷', description: '生成报告' },
          ]}
        />
      )}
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
        {!isMobile && (
          <div className="examNavigatorPanel">
            <div className="examNavigatorSummary">
              <span>答题进度</span>
              <strong>{answeredQuestionCount}/{examState.questions.length}</strong>
              <Progress percent={Math.round((answeredQuestionCount / examState.questions.length) * 100)} showInfo={false} strokeColor="#16736f" />
            </div>
            <ExamAnswerSheet
              answerMap={answerMap}
              currentIndex={currentIndex}
              questions={examState.questions}
              onSelectQuestion={setCurrentIndex}
            />
          </div>
        )}
      </div>
      <Drawer
        className="mobileExamAnswerSheetDrawer"
        title="考试答题卡"
        placement="bottom"
        height="82vh"
        open={isMobileAnswerSheetOpen}
        onClose={() => setIsMobileAnswerSheetOpen(false)}
      >
        <div className="examNavigatorSummary mobile">
          <span>答题进度</span>
          <strong>{answeredQuestionCount}/{examState.questions.length}</strong>
          <Progress percent={Math.round((answeredQuestionCount / examState.questions.length) * 100)} showInfo={false} strokeColor="#16736f" />
        </div>
        <ExamAnswerSheet
          answerMap={answerMap}
          currentIndex={currentIndex}
          questions={examState.questions}
          onSelectQuestion={(questionIndex) => {
            setCurrentIndex(questionIndex);
            setIsMobileAnswerSheetOpen(false);
          }}
        />
      </Drawer>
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

function clampExamNumber(value: number, minValue: number, maxValue: number): number {
  if (!Number.isFinite(value)) {
    return minValue;
  }
  return Math.min(maxValue, Math.max(minValue, Math.trunc(value)));
}

function ExamAnswerSheet({
  answerMap,
  currentIndex,
  questions,
  onSelectQuestion,
}: {
  answerMap: Record<number, string[]>;
  currentIndex: number;
  questions: StudyQuestion[];
  onSelectQuestion: (questionIndex: number) => void;
}) {
  return (
    <div className="examAnswerSheet" aria-label="考试答题卡">
      {questions.map((question, questionIndex) => (
        <AntdButton
          key={question.id}
          className={getExamAnswerSheetButtonClassName(questionIndex, currentIndex, answerMap[question.id])}
          onClick={() => onSelectQuestion(questionIndex)}
        >
          {questionIndex + 1}
        </AntdButton>
      ))}
    </div>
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
