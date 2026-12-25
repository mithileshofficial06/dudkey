"""Writes many numbers so that gzip can make them small. web/src/scene/model.ts reads them."""

import numpy as np


def words(values):
    """The low bytes first, then the high ones. That packs better."""
    values = values.astype(np.uint16)
    return (values & 255).astype(np.uint8).tobytes() + (values >> 8).astype(np.uint8).tobytes()


def steps(values):
    """Only the way from each number to the next. Small ones pack well, also below zero."""
    way = np.diff(values.astype(np.int32), prepend=0).astype(np.int16).astype(np.int32)
    return words((way << 1) ^ (way >> 15))
