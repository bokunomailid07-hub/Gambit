package com.voidgambit.app;

import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;

/**
 * Replaces the MainActivity that `npx cap add android` generates (see the "Install the app icons and activity" step in the Android workflows).
 * Asks the system for the display's highest refresh rate at the current resolution, so the WebView's requestAnimationFrame can run at 90 / 120 Hz.
 * The game's own frame-rate target (play/gfx.js) then decides how much of it to use.
 */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestHighRefreshRate();
    }

    @Override
    public void onResume() {
        super.onResume();
        requestHighRefreshRate();
    }

    private void requestHighRefreshRate() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        try {
            Display display = getWindowManager().getDefaultDisplay();
            Display.Mode current = display.getMode(), best = current;
            for (Display.Mode m : display.getSupportedModes()) {
                if (m.getPhysicalWidth() == current.getPhysicalWidth() && m.getPhysicalHeight() == current.getPhysicalHeight() && m.getRefreshRate() > best.getRefreshRate()) best = m;
            }
            if (best.getModeId() != current.getModeId()) {
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                lp.preferredDisplayModeId = best.getModeId();
                getWindow().setAttributes(lp);
            }
        } catch (Exception ignored) {
            // keep the system's default mode
        }
    }
}
