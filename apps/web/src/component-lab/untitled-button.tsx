import { useState } from 'react';
import { Button } from '@oripel/ui/components/button';
import { Label } from '@oripel/ui/components/label';
import { Switch } from '@oripel/ui/components/switch';

export function UntitledButtonReference() {
  const [disabled, setDisabled] = useState(false);
  const [clicks, setClicks] = useState(0);
  const [last, setLast] = useState('');
  return (
    <section id="untitled-button-reference" className="lab-section lab-depth">
      <h2 className="type-page-title">Untitled UI 按钮参考</h2>
      <p className="type-body text-muted-foreground">
        固定文字、颜色与尺寸，仅比较 Secondary 的边缘与阴影。
      </p>
      <div className="lab-depth-panel">
        <div className="lab-depth-pair">
          {['当前正式样式', 'Untitled UI 参考'].map((label, index) => (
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
                className={index === 1 ? 'lab-untitled-trial' : undefined}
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
            id="lab-untitled-disabled"
            checked={disabled}
            onCheckedChange={setDisabled}
          />
          <Label htmlFor="lab-untitled-disabled">禁用两个按钮</Label>
        </div>
        <p
          role="status"
          className="lab-depth-status type-meta text-muted-foreground"
        >
          {clicks ? `已点击「${last}」；共 ${clicks} 次。` : '尚未点击。'}
          演示不会选择或上传文件。
        </p>
      </div>
    </section>
  );
}
