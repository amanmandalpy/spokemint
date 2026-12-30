import logging
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler

logger = logging.getLogger("spokemint.http")


def spokemint_exception_handler(exc, context):
    response = exception_handler(exc, context)
    if response is None:
        view = context.get("view")
        logger.exception("Unhandled exception in %s", view.__class__.__name__ if view else "APIView")
        return Response(
            {
                "error": {
                    "status": status.HTTP_500_INTERNAL_SERVER_ERROR,
                    "message": "An unexpected internal error occurred.",
                    "details": None,
                }
            },
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    detail = response.data
    message = "Request failed."
    if isinstance(detail, dict):
        if "detail" in detail:
            message = str(detail["detail"])
        else:
            for field, val in detail.items():
                first = val[0] if isinstance(val, list) and val else val
                if first:
                    label = "" if field == "non_field_errors" else f"{field}: "
                    message = f"{label}{first}" if isinstance(first, str) and not first.endswith(".") else f"{first}"
                    break
    elif isinstance(detail, list) and detail:
        message = str(detail[0])

    response.data = {
        "error": {
            "status": response.status_code,
            "message": message,
            "details": detail,
        }
    }
    return response
