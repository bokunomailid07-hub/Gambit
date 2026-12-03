package com.voidgambit.app;

import android.content.pm.ActivityInfo;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The page (play/mobile.js) calls this through Capacitor.Plugins.VGNative.
 * setLandscape({ on: true }) locks the screen to landscape (either way up, following the sensor) while a game is being played;
 * { on: false } hands the orientation back to the system, so the start menu can follow the device.
 */
@CapacitorPlugin(name = "VGNative")
public class VGNative extends Plugin {
    @PluginMethod
    public void setLandscape(final PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        if (getActivity() == null) { call.resolve(); return; }
        getActivity().runOnUiThread(new Runnable() {
            @Override
            public void run() {
                getActivity().setRequestedOrientation(on ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                call.resolve();
            }
        });
    }
}
