import type { QuestionImage, StudyQuestion } from '../api/client';

type NetworkInformationLike = {
  effectiveType?: string;
  saveData?: boolean;
};

type NavigatorWithConnection = Navigator & {
  connection?: NetworkInformationLike;
  mozConnection?: NetworkInformationLike;
  webkitConnection?: NetworkInformationLike;
};

type BrowserWindowWithIdleCallback = Window & {
  requestIdleCallback?: (
    callback: (deadline: { didTimeout: boolean; timeRemaining: () => number }) => void,
    options?: { timeout?: number },
  ) => number;
};

type ImageWithFetchPriority = HTMLImageElement & {
  fetchPriority?: 'high' | 'low' | 'auto';
};

export type QuestionImagePrefetchOptions = {
  maxImagesPerQuestion?: number;
  maxTotalImages?: number;
};

const QUESTION_IMAGE_PATH_PREFIX = '/question-images/';
const DEFAULT_MAX_IMAGES_PER_QUESTION = 8;
const DEFAULT_MAX_TOTAL_IMAGES = 18;
const MAX_PENDING_IMAGE_PREFETCH_QUEUE_SIZE = 36;
const IMAGE_PREFETCH_MAX_CONCURRENCY = 1;
const IMAGE_PREFETCH_IDLE_TIMEOUT_MS = 1200;
const IMAGE_PREFETCH_FALLBACK_DELAY_MS = 220;
const IMAGE_PREFETCH_REQUEST_TIMEOUT_MS = 10000;
const SLOW_NETWORK_EFFECTIVE_TYPES = new Set(['slow-2g', '2g']);
const CONSERVATIVE_NETWORK_EFFECTIVE_TYPES = new Set(['3g']);
const CONSERVATIVE_NETWORK_TOTAL_LIMIT = 2;
const activeImageElements = new Set<HTMLImageElement>();
const completedImageUrls = new Set<string>();
const queuedImageUrls = new Set<string>();
const pendingImageUrls: string[] = [];

let activeImagePrefetchCount = 0;
let idleTaskHandle: number | null = null;

export function scheduleQuestionImagePrefetch(questions: StudyQuestion[], options: QuestionImagePrefetchOptions = {}) {
  if (!canPrefetchImages()) {
    return;
  }

  const maxTotalImages = getNetworkAwareTotalLimit(options.maxTotalImages ?? DEFAULT_MAX_TOTAL_IMAGES);
  if (maxTotalImages <= 0) {
    return;
  }

  const imageUrls = collectQuestionImagePrefetchUrls(
    questions,
    options.maxImagesPerQuestion ?? DEFAULT_MAX_IMAGES_PER_QUESTION,
  );
  let scheduledImageCount = 0;

  for (const imageUrl of imageUrls) {
    if (scheduledImageCount >= maxTotalImages) {
      break;
    }
    if (enqueueImagePrefetch(imageUrl)) {
      scheduledImageCount += 1;
    }
  }

  if (scheduledImageCount > 0) {
    scheduleImagePrefetchWork();
  }
}

export function collectQuestionImagePrefetchUrls(questions: StudyQuestion[], maxImagesPerQuestion = DEFAULT_MAX_IMAGES_PER_QUESTION) {
  const imageUrls: string[] = [];
  const seenImageUrls = new Set<string>();

  for (const question of questions) {
    let questionImageCount = 0;
    const appendImageUrl = (rawImageUrl?: string | null) => {
      if (questionImageCount >= maxImagesPerQuestion) {
        return;
      }
      const normalizedImageUrl = normalizeQuestionImageUrl(rawImageUrl);
      if (!normalizedImageUrl || seenImageUrls.has(normalizedImageUrl)) {
        return;
      }
      seenImageUrls.add(normalizedImageUrl);
      imageUrls.push(normalizedImageUrl);
      questionImageCount += 1;
    };

    appendQuestionImageList(question.images, appendImageUrl);
    appendHtmlImageUrls(question.questionHtml, appendImageUrl);

    for (const option of question.options) {
      appendQuestionImageList(option.images, appendImageUrl);
      appendHtmlImageUrls(option.html, appendImageUrl);
    }

    appendHtmlImageUrls(question.answerHtml, appendImageUrl);
    appendHtmlImageUrls(question.explanationHtml, appendImageUrl);
  }

  return imageUrls;
}

function appendQuestionImageList(images: QuestionImage[] | undefined, appendImageUrl: (rawImageUrl?: string | null) => void) {
  for (const image of images ?? []) {
    appendImageUrl(image.publicPath);
    appendImageUrl(image.url);
  }
}

function appendHtmlImageUrls(html: string | undefined, appendImageUrl: (rawImageUrl?: string | null) => void) {
  if (!html || typeof window === 'undefined' || typeof window.DOMParser === 'undefined') {
    return;
  }

  const htmlDocument = new window.DOMParser().parseFromString(html, 'text/html');
  for (const imageElement of Array.from(htmlDocument.images)) {
    appendImageUrl(imageElement.getAttribute('src'));
  }
}

function normalizeQuestionImageUrl(rawImageUrl?: string | null): string | null {
  if (!rawImageUrl || typeof window === 'undefined') {
    return null;
  }

  try {
    const imageUrl = new URL(rawImageUrl, window.location.origin);
    if (imageUrl.origin !== window.location.origin || !imageUrl.pathname.startsWith(QUESTION_IMAGE_PATH_PREFIX)) {
      return null;
    }
    return `${imageUrl.pathname}${imageUrl.search}`;
  } catch {
    return null;
  }
}

function enqueueImagePrefetch(imageUrl: string) {
  if (completedImageUrls.has(imageUrl) || queuedImageUrls.has(imageUrl)) {
    return false;
  }

  if (pendingImageUrls.length >= MAX_PENDING_IMAGE_PREFETCH_QUEUE_SIZE) {
    const droppedImageUrl = pendingImageUrls.shift();
    if (droppedImageUrl) {
      queuedImageUrls.delete(droppedImageUrl);
    }
  }

  pendingImageUrls.push(imageUrl);
  queuedImageUrls.add(imageUrl);
  return true;
}

function scheduleImagePrefetchWork() {
  if (idleTaskHandle !== null || typeof window === 'undefined') {
    return;
  }

  const browserWindow = window as BrowserWindowWithIdleCallback;
  const runImagePrefetchWork = () => {
    idleTaskHandle = null;
    processImagePrefetchQueue();
  };

  if (browserWindow.requestIdleCallback) {
    idleTaskHandle = browserWindow.requestIdleCallback(runImagePrefetchWork, {
      timeout: IMAGE_PREFETCH_IDLE_TIMEOUT_MS,
    });
    return;
  }

  idleTaskHandle = window.setTimeout(runImagePrefetchWork, IMAGE_PREFETCH_FALLBACK_DELAY_MS);
}

function processImagePrefetchQueue() {
  while (activeImagePrefetchCount < IMAGE_PREFETCH_MAX_CONCURRENCY && pendingImageUrls.length > 0) {
    const imageUrl = pendingImageUrls.shift();
    if (!imageUrl) {
      continue;
    }

    queuedImageUrls.delete(imageUrl);
    if (completedImageUrls.has(imageUrl)) {
      continue;
    }

    activeImagePrefetchCount += 1;
    void prefetchImage(imageUrl).finally(() => {
      completedImageUrls.add(imageUrl);
      activeImagePrefetchCount -= 1;
      if (pendingImageUrls.length > 0) {
        scheduleImagePrefetchWork();
      }
    });
  }
}

function prefetchImage(imageUrl: string) {
  return new Promise<void>((resolve) => {
    const imageElement = new Image() as ImageWithFetchPriority;
    let timeoutHandle: number | null = null;
    const settleImagePrefetch = () => {
      if (timeoutHandle !== null) {
        window.clearTimeout(timeoutHandle);
      }
      imageElement.onload = null;
      imageElement.onerror = null;
      activeImageElements.delete(imageElement);
      resolve();
    };

    imageElement.decoding = 'async';
    imageElement.fetchPriority = 'low';
    imageElement.onload = settleImagePrefetch;
    imageElement.onerror = settleImagePrefetch;
    activeImageElements.add(imageElement);
    timeoutHandle = window.setTimeout(settleImagePrefetch, IMAGE_PREFETCH_REQUEST_TIMEOUT_MS);
    imageElement.src = imageUrl;
  });
}

function canPrefetchImages() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || typeof Image === 'undefined') {
    return false;
  }

  const networkInformation = getNetworkInformation();
  return !networkInformation?.saveData && !SLOW_NETWORK_EFFECTIVE_TYPES.has(networkInformation?.effectiveType ?? '');
}

function getNetworkAwareTotalLimit(maxTotalImages: number) {
  const networkInformation = getNetworkInformation();
  if (CONSERVATIVE_NETWORK_EFFECTIVE_TYPES.has(networkInformation?.effectiveType ?? '')) {
    return Math.min(maxTotalImages, CONSERVATIVE_NETWORK_TOTAL_LIMIT);
  }
  return maxTotalImages;
}

function getNetworkInformation() {
  if (typeof navigator === 'undefined') {
    return undefined;
  }
  const navigatorWithConnection = navigator as NavigatorWithConnection;
  return navigatorWithConnection.connection ?? navigatorWithConnection.mozConnection ?? navigatorWithConnection.webkitConnection;
}
