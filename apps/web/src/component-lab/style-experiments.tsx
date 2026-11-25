import { useEffect, useRef, useState } from 'react';
import { Button } from '@oripel/ui/components/button';
import { initialSample, isSampleState, styles } from './style-contract';

export function StyleExperiments({ theme }: { theme: 'dark' | 'light' }) {
  const frames = useRef<(HTMLIFrameElement | null)[]>([]);
  const state = useRef(initialSample);
  const [revision, setRevision] = useState(0);
  const [compare, setCompare] = useState(false);
  const heights = useRef([0, 0, 0]);
  const [height, setHeight] = useState(1200);
  function send(index: number, message: object) {
    frames.current[index]?.contentWindow?.postMessage(
      { type: 'component-lab', ...message },
      location.origin,
    );
  }
  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (event.origin !== location.origin) return;
      const index = frames.current.findIndex(
        (frame) => frame?.contentWindow === event.source,
      );
      if (index < 0) return;
      if (event.data?.type === 'component-style-ready')
        send(index, { theme, sample: state.current });
      if (
        event.data?.type === 'component-style-height' &&
        Number.isFinite(event.data.height) &&
        event.data.height > 0 &&
        event.data.height < 5000
      ) {
        heights.current[index] = event.data.height;
        setHeight(Math.max(...heights.current));
      }
      if (
        event.data?.type === 'component-style-state' &&
        isSampleState(event.data.sample)
      ) {
        state.current = event.data.sample;
        frames.current.forEach((_, other) => {
          if (other !== index) send(other, { sample: state.current });
        });
      }
    };
    window.addEventListener('message', listener);
    frames.current.forEach((_, index) => send(index, { theme }));
    return () => window.removeEventListener('message', listener);
  }, [theme, revision]);
  return (
    <section id="experiments" className="lab-section">
      <div className="lab-experiment-heading">
        <div>
          <h2 className="type-page-title">风格实验</h2>
          <p className="type-body text-muted-foreground">
            同一组内容，三种表面语言。输入与选择同步，可直接操作；向下体验完整岛屿。
          </p>
        </div>
        <div className="lab-row">
          <Button
            variant="outline"
            onClick={() => {
              const next = !compare;
              setCompare(next);
              frames.current.forEach((_, index) =>
                send(index, { comparePopover: next }),
              );
            }}
          >
            {compare ? '收起浮层对照' : '展开浮层对照'}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              state.current = initialSample;
              setCompare(false);
              setRevision((value) => value + 1);
            }}
          >
            复原小样演示
          </Button>
        </div>
      </div>
      <div className="lab-comparisons">
        {styles.map((style, index) => (
          <article
            key={style.id}
            className="lab-comparison"
            data-comparison={style.id}
          >
            <div className="lab-comparison-caption">
              <h3 className="type-section-title">{style.name}</h3>
              <p className="type-meta text-muted-foreground">
                {style.description}
              </p>
            </div>
            <iframe
              key={revision}
              ref={(node) => {
                frames.current[index] = node;
              }}
              title={`${style.name}组件小样`}
              src={`/component-lab.html?specimen=style&style=${style.id}`}
              className="lab-comparison-frame"
              style={{ height }}
              sandbox="allow-scripts allow-same-origin allow-forms"
            />
          </article>
        ))}
      </div>
      <p className="type-meta text-muted-foreground lab-experiment-note">
        待体验候选，仅在拆解台生效。浮层各自独立操作；“展开浮层对照”同时展示收藏详情。完整搜索、书签树与设置请使用下方同一个产品实例。
      </p>
    </section>
  );
}
