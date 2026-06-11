const LOADING_STATUS_ITEMS = ['题库数据', '学习进度', '错题队列'] as const;

export default function Loading() {
  return (
    <div className="routeLoadingPage" role="status" aria-live="polite">
      <div className="routeLoadingMark" />
      <strong>HCIP 安全刷题</strong>
      <span>正在加载学习工作台</span>
      <div className="routeLoadingTrack">
        {LOADING_STATUS_ITEMS.map((item) => <em key={item}>{item}</em>)}
      </div>
    </div>
  );
}
