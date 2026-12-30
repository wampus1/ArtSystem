// Slices sheets exported by AI Game Toolkit (NAME.png with NAME.json beside it) and makes one AnimationClip per
// animation, whenever such a sheet is imported. Needs the package "2D Sprite" (part of every 2D project).
#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEditor.U2D.Sprites;
using UnityEngine;

public class ArtSystemImporter : AssetPostprocessor
{
    [Serializable] class Rect4 { public int x, y, w, h; }
    [Serializable] class Pivot { public float x, y; }
    [Serializable] class Sheet { public string format; public string normal; public int frameWidth, frameHeight; public Pivot pivot; public Rect4[] frames; }
    class Clip { public string name; public float fps; public bool loop; public int[] frames; }

    static string JsonOf(string png) => Path.ChangeExtension(png, ".json");
    static string Text(string png) { var j = JsonOf(png); if (!File.Exists(j)) return null; var t = File.ReadAllText(j); return t.Contains("\"artsystem-sheet\"") ? t : null; }

    void OnPreprocessTexture()
    {
        var ti = (TextureImporter)assetImporter;
        if (assetPath.EndsWith("_n.png") && Text(assetPath.Replace("_n.png", ".png")) != null) { ti.textureType = TextureImporterType.NormalMap; ti.filterMode = FilterMode.Point; ti.textureCompression = TextureImporterCompression.Uncompressed; return; }
        var text = Text(assetPath); if (text == null) return;
        var s = JsonUtility.FromJson<Sheet>(text);
        ti.textureType = TextureImporterType.Sprite; ti.spriteImportMode = SpriteImportMode.Multiple; ti.filterMode = FilterMode.Point; ti.mipmapEnabled = false; ti.maxTextureSize = 16384;
        ti.textureCompression = TextureImporterCompression.Uncompressed; ti.spritePixelsPerUnit = 16;
        ti.GetSourceTextureWidthAndHeight(out _, out var H);
        var f = new SpriteDataProviderFactories(); f.Init();
        var data = f.GetSpriteEditorDataProviderFromObject(ti); data.InitSpriteEditorDataProvider();
        var old = data.GetSpriteRects().ToDictionary(r => r.name, r => r.spriteID); // references in scenes survive a new export
        var name = Path.GetFileNameWithoutExtension(assetPath);
        data.SetSpriteRects(s.frames.Select((r, i) => { var n = name + "_" + i; return new SpriteRect { name = n, spriteID = old.TryGetValue(n, out var id) ? id : GUID.Generate(), rect = new Rect(r.x, H - r.y - r.h, r.w, r.h), alignment = SpriteAlignment.Custom, pivot = new Vector2(s.pivot.x / s.frameWidth, 1f - s.pivot.y / s.frameHeight) }; }).ToArray());
        data.Apply();
    }

    static void OnPostprocessAllAssets(string[] imported, string[] deleted, string[] moved, string[] movedFrom)
    {
        foreach (var path in imported.Where(p => p.EndsWith(".png")))
        {
            var text = Text(path); if (text == null) continue;
            var sprites = AssetDatabase.LoadAllAssetsAtPath(path).OfType<Sprite>().ToDictionary(s => s.name); var name = Path.GetFileNameWithoutExtension(path);
            foreach (var c in Clips(text))
            {
                if (c.frames.Any(i => !sprites.ContainsKey(name + "_" + i))) continue;
                var file = Path.GetDirectoryName(path) + "/" + name + "_" + c.name + ".anim"; var clip = AssetDatabase.LoadAssetAtPath<AnimationClip>(file); var fresh = clip == null; if (fresh) clip = new AnimationClip();
                clip.frameRate = c.fps; var keys = c.frames.Select((i, k) => new ObjectReferenceKeyframe { time = k / c.fps, value = sprites[name + "_" + i] }).ToList(); keys.Add(new ObjectReferenceKeyframe { time = c.frames.Length / c.fps, value = keys.Last().value });
                AnimationUtility.SetObjectReferenceCurve(clip, EditorCurveBinding.PPtrCurve("", typeof(SpriteRenderer), "m_Sprite"), keys.ToArray());
                var set = AnimationUtility.GetAnimationClipSettings(clip); set.loopTime = c.loop; AnimationUtility.SetAnimationClipSettings(clip, set);
                if (fresh) AssetDatabase.CreateAsset(clip, file); else EditorUtility.SetDirty(clip);
            }
        }
    }

    // JsonUtility reads no dictionaries: the animations are taken from the text
    static IEnumerable<Clip> Clips(string text)
    {
        var from = text.IndexOf("\"animations\""); var to = text.LastIndexOf("\"frames\""); if (from < 0 || to < from) yield break;
        foreach (Match m in Regex.Matches(text.Substring(from, to - from), "\"(\\w+)\":\\s*\\{\\s*\"fps\":\\s*([\\d.]+),\\s*\"mode\":\\s*\"(\\w+)\"[^\\[\\]]*?\"frames\":\\s*\\[([^\\]]*)\\]"))
            yield return new Clip { name = m.Groups[1].Value, fps = float.Parse(m.Groups[2].Value, System.Globalization.CultureInfo.InvariantCulture), loop = m.Groups[3].Value != "once", frames = m.Groups[4].Value.Split(',').Select(v => int.Parse(v.Trim())).ToArray() };
    }
}
#endif
