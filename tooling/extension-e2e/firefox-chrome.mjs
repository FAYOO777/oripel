import * as fs from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

// Adapt the pinned web-ext RDP client to modern asynchronous console replies.
// This is a protocol adapter, not a replacement for any extension/browser API.
export async function chromeInspector(
  remote,
  request,
  { bounded, delay, until },
) {
  const handle = remote.client._handleMessage.bind(remote.client);
  remote.client._handleMessage = (packet) => {
    if (packet.type === 'pageError') {
      remote.client.emit('e2e-page-error', packet.pageError);
      return;
    }
    if (packet.type === 'evaluationResult') {
      remote.client.emit('e2e-evaluation-result', packet);
      return;
    }
    handle(packet);
  };
  const { processDescriptor } = await request({
    to: 'root',
    type: 'getProcess',
    id: 0,
  });
  const { process: target } = await request({
    to: processDescriptor.actor,
    type: 'getTarget',
  });
  return {
    target,
    async evaluate(expression) {
      const packets = [];
      const listen = (packet) => packets.push(packet);
      remote.client.on('e2e-evaluation-result', listen);
      try {
        const { resultID } = await request({
          to: target.consoleActor,
          type: 'evaluateJSAsync',
          text: expression,
        });
        return await bounded(
          (async () => {
            for (let n = 0; n < 125; n++) {
              const packet = packets.find((p) => p.resultID === resultID);
              if (packet) {
                if (packet.hasException) throw Error(packet.exceptionMessage);
                assert.equal(
                  typeof packet.result,
                  'string',
                  'Chrome evaluation must return a bounded JSON string',
                );
                return JSON.parse(packet.result);
              }
              await delay(40);
            }
            throw Error('No Firefox chrome evaluation result');
          })(),
          'Firefox browser-chrome evaluation',
          6000,
        );
      } finally {
        remote.client.off('e2e-evaluation-result', listen);
      }
    },
    async approveAuthentication(
      output,
      env,
      kind = 'authentication',
      allow = true,
    ) {
      let state;
      await until(async () => {
        state = await this.evaluate(`JSON.stringify((()=>{
          const w=Services.wm.getMostRecentWindow('navigator:browser');
          const panel=w.document.getElementById('notification-popup');
          const n=w.document.getElementById('addon-webext-permissions-notification');
          if(panel?.state!=='open'||!n)return {open:false};
          const b=n.querySelector(${JSON.stringify(allow ? '.popup-notification-primary-button' : '.popup-notification-secondary-button')});
          const rect=b.getBoundingClientRect();
          return {open:true,name:n.getAttribute('name'),button:b.getAttribute('label'),disabled:b.disabled,
            required:n.querySelector('#addon-webext-perm-list-required')?.textContent,
            data:n.querySelector('#addon-webext-perm-list-data-collection')?.textContent,
            x:Math.round(w.mozInnerScreenX+rect.x+rect.width/2),y:Math.round(w.mozInnerScreenY+rect.y+rect.height/2)};
        })())`);
        return state.open && !state.disabled;
      }, 'Firefox authenticationInfo permission prompt');
      assert.equal(state.name, 'FFF Start');
      assert.equal(state.button, allow ? 'Allow' : 'Deny');
      if (kind === 'authentication') {
        assert.equal(state.required, '');
        assert.match(state.data, /authentication information/);
      } else {
        assert.match(state.required, /bookmark/i);
      }
      await fs.writeFile(
        join(
          output,
          `${kind === 'authentication' ? 'authentication-consent' : kind + '-' + (allow ? 'allow' : 'deny')}.json`,
        ),
        JSON.stringify(state, null, 2),
      );
      execFileSync(
        'python3',
        [
          resolve('tooling/extension-e2e/capture-display.py'),
          join(
            output,
            `${kind === 'authentication' ? 'authentication-consent' : kind + '-' + (allow ? 'allow' : 'deny')}.png`,
          ),
        ],
        { env, timeout: 5000 },
      );
      execFileSync(
        'xdotool',
        ['mousemove', String(state.x), String(state.y), 'click', '1'],
        { env, timeout: 5000 },
      );
      await until(
        async () =>
          !(
            await this.evaluate(
              `JSON.stringify({open:Services.wm.getMostRecentWindow('navigator:browser').document.getElementById('notification-popup').state==='open'})`,
            )
          ).open,
        'Firefox consent accepted',
      );
    },
  };
}
