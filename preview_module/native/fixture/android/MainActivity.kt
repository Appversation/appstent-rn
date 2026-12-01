package com.appstentrnframework

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.SurfaceTexture
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.view.Surface
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.TextureView
import android.view.View
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import com.appstent.preview.PreviewDocumentRequest
import com.appstent.preview.PreviewSurfaceView
import com.facebook.react.interfaces.fabric.ReactSurface
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException

class MainActivity : ComponentActivity() {
    private val app get() = application as MainApplication
    private val handler = Handler(Looper.getMainLooper())
    private val roots = mutableListOf<ReactSurface>()
    private val frames = mutableSetOf<String>()
    private lateinit var host: FrameLayout
    private lateinit var left: PreviewSurfaceView
    private lateinit var right: PreviewSurfaceView
    private var updated = false
    private var rightLayout = false
    private var reattachingRight = false
    private var completed = false
    private var checkingControls = false
    private val controlChecks = mutableSetOf<String>()
    private val media = mutableMapOf<String, FixtureCamera>()
    private var pendingLeft: ((JSONObject?) -> Unit)? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        host = FrameLayout(this).apply { setBackgroundColor(Color.WHITE) }
        setContentView(host)
        left = surface("left")
        right = surface("right")
        attach(left, 60)
        val width = resources.displayMetrics.widthPixels - dp(32)
        val height = dp(155)
        right.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY))
        right.layout(0, 0, width, height)
        installRevision(left, "left", "r1", "ios")
        installRevision(right, "right", "r1", "android")
        roots.forEach { it.start() }
        handler.postDelayed({
            if (!completed) Log.e("RN2", "FAIL timeout")
        }, 20_000)
    }

    override fun onResume() { super.onResume(); app.reactHost.onHostResume(this) }
    override fun onPause() { app.reactHost.onHostPause(this); super.onPause() }
    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        left.close()
        right.close()
        roots.forEach { it.stop(); it.detach() }
        app.reactHost.onHostDestroy(this)
        super.onDestroy()
    }

    private fun surface(id: String): PreviewSurfaceView {
        val root = app.reactHost.createSurface(this, "AppstentPreview", Bundle().apply { putString("surfaceId", id) })
        roots.add(root)
        return PreviewSurfaceView(this, app.previewBridge, id, requireNotNull(root.view), ::resolve) { event(id, it) }.apply {
            setBackgroundColor(if (id == "left") Color.rgb(232, 245, 255) else Color.rgb(230, 250, 237))
        }
    }

    private fun installRevision(view: PreviewSurfaceView, id: String, revision: String, profile: String) {
        media.remove(id)?.let { view.removeView(it.container) }
        view.setSnapshot(snapshot(id, revision, profile))
        val next = FixtureCamera("${id}_${revision}")
        view.addView(next.container, FrameLayout.LayoutParams(dp(52), dp(52), Gravity.TOP or Gravity.RIGHT).apply {
            rightMargin = dp(12)
            topMargin = dp(90)
        })
        media[id] = next
        if (!view.registerMediaView(next.camera, revision) { next.provideFrame && next.cameraReady }) {
            Log.e("RN2", "FAIL current media registration")
        }
        if (revision == "r2" && view.registerMediaView(next.camera, "r1") { true }) {
            Log.e("RN2", "FAIL obsolete media registration")
        }
        media[if (id == "left") "right" else "left"]?.let { sibling ->
            if (view.registerMediaView(sibling.camera, revision) { true }) {
                Log.e("RN2", "FAIL cross-surface media registration")
            }
        }
    }

    private fun attach(surface: PreviewSurfaceView, top: Int) {
        host.addView(surface, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, dp(155)).apply {
            setMargins(dp(16), dp(top), dp(16), 0)
        })
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    private fun resolve(request: PreviewDocumentRequest, reply: (JSONObject?) -> Unit) {
        val (id, revision, _, identifier) = request
        if (checkingControls && id == "left" && revision == "r2" && identifier == "shared") {
            Log.i("RN2", "invalidation requested left:r2")
            reply(text("Invalidated left include", 24))
            completeControl("invalidate")
            return
        }
        Log.i("RN2", "request $id $revision $identifier")
        if (identifier != "shared") { reply(null); return }
        if (id == "left" && revision == "r1" && !updated) {
            pendingLeft = reply
            updateWhenBothAttached()
        } else reply(text("Incorrect profile", 24)
            .put("ios:text", "$id $revision iOS include")
            .put("android:text", "$id $revision Android include"))
    }

    private fun event(id: String, event: Map<String, Any?>) {
        val type = event["type"]
        val revision = event["revision"] ?: ""
        val attached = (if (id == "left") left else right).isAttachedToWindow
        Log.i("RN2", "$type $id:$revision attached=$attached")
        if (type == "motionReplayed") {
            if (id != "left" || revision != "r2" || (event["replay"] as? Number)?.toInt() != 1) {
                Log.e("RN2", "FAIL replay scope")
                return
            }
            completeControl("replay")
        }
        if (id == "right" && type == "layoutReady" && !rightLayout) {
            rightLayout = true
            if (attached) { Log.e("RN2", "FAIL right layout was not detached"); return }
            expectRejected(right, "r1", "initial-detached")
            handler.postDelayed({
                if ("right:r1" in frames) Log.e("RN2", "FAIL premature frame")
                else {
                    attach(right, 229)
                    Log.i("RN2", "attached right")
                    expectRejected(right, "r1", "initial-before-frame")
                }
            }, 300)
        }
        if (type == "frameReady") {
            if (id == "right" && revision == "r1" && reattachingRight) {
                reattachingRight = false
                handler.post { confirmReattachedCapture() }
                return
            }
            if (!attached || !frames.add("$id:$revision")) Log.e("RN2", "FAIL misplaced frame")
            updateWhenBothAttached()
            if (id == "left" && revision == "r2") deliverLateReply()
        }
    }

    private fun updateWhenBothAttached() {
        if (updated || pendingLeft == null || "right:r1" !in frames || "left:r1" !in frames) return
        updated = true
        handler.postDelayed({
            media["left"]?.provideFrame = false
            expectRejected(left, "r1", "media-frame-unavailable")
            media["left"]?.provideFrame = true
            save(left, "r1", "left-r1-before-update.png") {
                Log.i("RN2", "capture accepted left-before-update")
                left.capture("r1") { image ->
                    if (image == null) Log.i("RN2", "capture rejected superseded-in-flight")
                    else { image.recycle(); Log.e("RN2", "FAIL superseded in-flight capture") }
                }
                installRevision(left, "left", "r2", "ios")
                expectRejected(left, "r1", "superseded-left")
                expectRejected(left, "r2", "left-before-frame")
                save(right, "r1", "right-r1-during-update.png") {
                    Log.i("RN2", "capture accepted right-during-update")
                }
            }
        }, 1000)
    }

    private fun deliverLateReply() {
        val reply = checkNotNull(pendingLeft)
        pendingLeft = null
        handler.postDelayed({
            reply(text("OBSOLETE LEFT", 24))
            Log.i("RN2", "late reply left:r1")
            captureFinalRevisions()
        }, 800)
    }

    private fun expectRejected(view: PreviewSurfaceView, revision: String, scenario: String) {
        view.capture(revision) { image ->
            if (image == null) Log.i("RN2", "capture rejected $scenario")
            else { image.recycle(); Log.e("RN2", "FAIL capture accepted $scenario") }
        }
    }

    private fun expectCapture(view: PreviewSurfaceView, revision: String, scenario: String, next: () -> Unit) {
        view.capture(revision) { image ->
            if (image == null) Log.e("RN2", "FAIL missing capture $scenario")
            else {
                image.recycle()
                Log.i("RN2", "capture accepted $scenario")
                next()
            }
        }
    }

    private fun captureFinalRevisions() {
        expectRejected(left, "r1", "left-after-late-reply")
        expectRejected(right, "r2", "wrong-surface-revision")
        save(left, "r2", "left-r2.png") {
            save(right, "r1", "right-r1.png") {
                right.capture("r1") { image ->
                    if (image == null) Log.i("RN2", "capture rejected detached-in-flight")
                    else { image.recycle(); Log.e("RN2", "FAIL detached in-flight capture") }
                }
                host.removeView(right)
                expectRejected(right, "r1", "detached-after-frame")
                reattachingRight = true
                attach(right, 229)
                expectRejected(right, "r1", "reattached-before-frame")
            }
        }
    }

    private fun confirmReattachedCapture() {
        handler.postDelayed({
            expectCapture(right, "r1", "reattached-right") {
                checkingControls = true
                if (!left.setSelectedPath("$.views[0]", "r2") || left.setSelectedPath("$.views[0]", "r1") ||
                    right.setSelectedPath("$.views[0]", "r1") || left.invalidateDocument("shared", "r1") ||
                    !left.invalidateDocument("shared", "r2") || right.replayMotion("r1") || !left.replayMotion("r2")) {
                    Log.e("RN2", "FAIL native revision controls")
                }
            }
        }, 800)
    }

    private fun completeControl(control: String) {
        controlChecks.add(control)
        if (controlChecks == setOf("invalidate", "replay")) {
            completed = true
            Log.i("RN2", "PASS native revision controls")
            Log.i("RN2", "PASS native snapshots and revision sequence")
        }
    }

    private fun save(view: PreviewSurfaceView, revision: String, name: String, next: () -> Unit) {
        view.capture(revision) { image ->
            if (image == null) {
                Log.e("RN2", "FAIL missing capture $name")
                return@capture
            }
            try {
                val directory = getExternalFilesDir(null) ?: throw IOException("Fixture output unavailable")
                val written = File(directory, name).outputStream().use {
                    image.compress(Bitmap.CompressFormat.PNG, 100, it)
                }
                if (!written) throw IOException("PNG encode failed")
                Log.i("RN2", "capture saved $name ${image.width}x${image.height}")
            } catch (_: IOException) {
                Log.e("RN2", "FAIL capture write $name")
                return@capture
            } finally {
                image.recycle()
            }
            next()
        }
    }

    private inner class FixtureCamera(clip: String) {
        val camera: View = if (clip == "right_r1") TextureView(this@MainActivity) else SurfaceView(this@MainActivity)
        val container = FrameLayout(this@MainActivity).apply {
            addView(camera, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        }
        var provideFrame = true
        var cameraReady = false
            private set

        init {
            val cameraColor = when (clip) {
                "left_r1" -> Color.rgb(240, 144, 32)
                "left_r2" -> Color.rgb(32, 192, 192)
                else -> Color.rgb(192, 32, 192)
            }
            when (camera) {
                is SurfaceView -> camera.holder.addCallback(object : SurfaceHolder.Callback {
                    override fun surfaceCreated(holder: SurfaceHolder) {}
                    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
                        val canvas = holder.lockCanvas() ?: return
                        canvas.drawColor(cameraColor)
                        holder.unlockCanvasAndPost(canvas)
                        cameraReady = true
                    }
                    override fun surfaceDestroyed(holder: SurfaceHolder) { cameraReady = false }
                })
                is TextureView -> camera.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                    override fun onSurfaceTextureAvailable(texture: SurfaceTexture, width: Int, height: Int) {
                        val surface = Surface(texture)
                        try {
                            val canvas = surface.lockCanvas(null)
                            canvas.drawColor(cameraColor)
                            surface.unlockCanvasAndPost(canvas)
                        } finally {
                            surface.release()
                        }
                    }
                    override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, width: Int, height: Int) {}
                    override fun onSurfaceTextureUpdated(texture: SurfaceTexture) { cameraReady = true }
                    override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean {
                        cameraReady = false
                        return true
                    }
                }
            }
        }
    }

    private fun text(value: String, size: Int) = JSONObject().put("type", "text").put("text", value).put("fontSize", size)

    private fun snapshot(id: String, revision: String, profile: String) = JSONObject()
        .put("bridgeVersion", 1).put("revision", revision).put("profile", profile)
        .put("interactionMode", if (id == "left") "livePreview" else "sample")
        .put("fontFamilies", JSONObject().put("Fixture", if (id == "left") "monospace" else "serif"))
        .put("document", JSONObject().put("type", "vStack").put("spacing", 12).put("views", JSONArray()
            .put(text("$id $revision root", 28).put("font", "Fixture")
                .put("motion", JSONObject().put("preset", "fadeIn").put("durationMs", 100)))
            .put(JSONObject().put("type", "included").put("source", "shared"))
            .put(JSONObject().put("type", "video").put("source", "${id}_${revision}").put("sourceType", "local")
                .put("autoplay", true).put("autoLoop", true).put("isMuted", true).put("width", 52).put("height", 52))))
}
