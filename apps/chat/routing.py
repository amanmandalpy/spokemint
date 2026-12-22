from django.urls import re_path
from apps.chat.consumers import SpokemintChatConsumer
from apps.community.consumers import RoomChatConsumer

websocket_urlpatterns = [
    re_path(r"^ws/chat/?$", SpokemintChatConsumer.as_asgi()),
    re_path(r"^ws/room/(?P<slug>[-\w]+)/?$", RoomChatConsumer.as_asgi()),
]
