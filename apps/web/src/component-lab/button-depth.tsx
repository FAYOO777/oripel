import { useState } from 'react';
import { Button } from '@oripel/ui/components/button';
import { Label } from '@oripel/ui/components/label';
import { Switch } from '@oripel/ui/components/switch';

export function ButtonDepthExperiment() {
  const [disabled, setDisabled] = useState(false);
  const [clicks, setClicks] = useState(0);
  const [last, setLast] = useState('');
  return (
    <section id="button-depth" className="lab-section lab-depth">
      <h2 className="type-page-title">按钮厚度对照</h2>
      <p className="type-body text-muted-foreground">
        同样的颜色与尺寸，只比较边缘和按压反馈。
      </p>
      <div className="lab-depth-panel">
        <div className="lab-depth-pair">
          {['当前', '轻微厚度'].map((label, index) => (
            <div
              key={label}
              className="lab-depth-sample"
              role="group"
              aria-label={label}
            >
              <p className="type-label">{label}</p>
              <Button
                variant="outline"
                size="sm"
                className={index === 1 ? 'lab-depth-trial' : undefined}
                disabled={disabled}
                onClick={() => {
                  setClicks((value) => value + 1);
                  setLast(label);
                }}
              >
                上传图标
              </Button>
            </div>
          ))}
        </div>
        <div className="lab-depth-disable">
          <Switch
            id="lab-depth-disabled"
            checked={disabled}
            onCheckedChange={setDisabled}
          />
          <Label htmlFor="lab-depth-disabled">禁用两个按钮</Label>
        </div>
        <p
          role="status"
          className="lab-depth-status type-meta text-muted-foreground"
        >
          {clicks ? `已点击「${last}」；共 ${clicks} 次。` : '尚未点击。'}
          点击仅反馈本页演示，不会上传文件。
        </p>
      </div>
    </section>
  );
}
