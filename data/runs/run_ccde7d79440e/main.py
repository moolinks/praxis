import os, sys
while True:
    pass

try:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    os.makedirs("figs", exist_ok=True)
    for _i, _n in enumerate(plt.get_fignums()):
        plt.figure(_n).savefig(os.path.join("figs", "fig%d.png" % _i), dpi=110, bbox_inches="tight")
except Exception:
    pass
