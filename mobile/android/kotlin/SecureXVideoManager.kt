package com.ashrafabdalla.securex

import android.widget.MediaController
import android.widget.VideoView
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.NativeModule
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManager
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.ReactPackage

class SecureXVideoManager : SimpleViewManager<VideoView>() {
  override fun getName() = "SecureXVideo"

  override fun createViewInstance(c: ThemedReactContext): VideoView {
    val v = VideoView(c)
    val mc = MediaController(c)
    mc.setAnchorView(v)
    v.setMediaController(mc)
    return v
  }

  @ReactProp(name = "path")
  fun setPath(v: VideoView, path: String?) {
    if (path == null) return
    v.setVideoPath(path)
    v.setOnPreparedListener { v.start() }
  }
}

class SecureXPackage : ReactPackage {
  override fun createNativeModules(c: ReactApplicationContext): List<NativeModule> = listOf(SecureXModule(c))
  override fun createViewManagers(c: ReactApplicationContext): List<ViewManager<*, *>> = listOf(SecureXVideoManager())
}
