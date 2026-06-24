import { BootLoading, BOOT_LOADING_PROGRESS } from './components/BootLoading';

export default function Loading() {
  return <BootLoading progress={BOOT_LOADING_PROGRESS.routeModule} />;
}
